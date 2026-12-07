#include <inttypes.h>
#include <stdio.h>

#include "driver/touch_sens.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "touch_sensor.h"

enum {
    TOUCH_CHANNEL_COUNT = 3,
    TOUCH_PLOT_HZ = 10,
    TOUCH_HISTORY_COUNT = TOUCH_PLOT_HZ * 4,
};

static const int touch_channels[TOUCH_CHANNEL_COUNT] = {7, 8, 9};
static touch_channel_handle_t pads[TOUCH_CHANNEL_COUNT];
static int gpios[TOUCH_CHANNEL_COUNT];
static uint32_t history[TOUCH_CHANNEL_COUNT][TOUCH_HISTORY_COUNT];
static portMUX_TYPE history_lock = portMUX_INITIALIZER_UNLOCKED;
static size_t next_sample;
static size_t history_count;

static void dashboard_touch_task(void *arg)
{
    touch_sensor_handle_t sensor = arg;
    TickType_t last_scan = xTaskGetTickCount();
    for (;;) {
        xTaskDelayUntil(&last_scan, pdMS_TO_TICKS(1000 / TOUCH_PLOT_HZ));

        esp_err_t err = touch_sensor_trigger_oneshot_scanning(sensor, 80);
        uint32_t values[TOUCH_CHANNEL_COUNT];
        for (size_t i = 0; err == ESP_OK && i < TOUCH_CHANNEL_COUNT; ++i) {
            err = touch_channel_read_data(pads[i], TOUCH_CHAN_DATA_TYPE_RAW, &values[i]);
        }
        if (err != ESP_OK) {
            portENTER_CRITICAL(&history_lock);
            history_count = 0;
            portEXIT_CRITICAL(&history_lock);
            continue;
        }

        portENTER_CRITICAL(&history_lock);
        for (size_t i = 0; i < TOUCH_CHANNEL_COUNT; ++i) {
            history[i][next_sample] = values[i];
        }
        next_sample = (next_sample + 1) % TOUCH_HISTORY_COUNT;
        if (history_count < TOUCH_HISTORY_COUNT) {
            ++history_count;
        }
        portEXIT_CRITICAL(&history_lock);
    }
}

esp_err_t dashboard_touch_start(void)
{
    touch_sensor_sample_config_t sample =
        TOUCH_SENSOR_V1_DEFAULT_SAMPLE_CONFIG(5.0, TOUCH_VOLT_LIM_L_0V5, TOUCH_VOLT_LIM_H_1V7);
    const touch_sensor_config_t config = TOUCH_SENSOR_DEFAULT_BASIC_CONFIG(1, &sample);
    const touch_channel_config_t channel_config = {
        .charge_speed = TOUCH_CHARGE_SPEED_7,
        .init_charge_volt = TOUCH_INIT_CHARGE_VOLT_DEFAULT,
        .group = TOUCH_CHAN_TRIG_GROUP_BOTH,
    };
    touch_sensor_handle_t sensor;
    esp_err_t err = touch_sensor_new_controller(&config, &sensor);
    if (err != ESP_OK) {
        return err;
    }

    for (size_t i = 0; i < TOUCH_CHANNEL_COUNT; ++i) {
        err = touch_sensor_new_channel(sensor, touch_channels[i], &channel_config, &pads[i]);
        if (err != ESP_OK) {
            goto cleanup;
        }
        touch_chan_info_t info;
        err = touch_sensor_get_channel_info(pads[i], &info);
        if (err != ESP_OK) {
            goto cleanup;
        }
        gpios[i] = info.chan_gpio;
    }
    err = touch_sensor_enable(sensor);
    if (err == ESP_OK) {
        if (xTaskCreate(dashboard_touch_task, "touch_sensor", 4096, sensor, tskIDLE_PRIORITY + 2, NULL) == pdPASS) {
            return ESP_OK;
        }
        touch_sensor_disable(sensor);
        err = ESP_ERR_NO_MEM;
    }

cleanup:
    for (size_t i = 0; i < TOUCH_CHANNEL_COUNT; ++i) {
        if (pads[i] != NULL) {
            touch_sensor_del_channel(pads[i]);
            pads[i] = NULL;
        }
    }
    touch_sensor_del_controller(sensor);
    return err;
}

esp_err_t dashboard_touch_get_handler(httpd_req_t *req)
{
    uint32_t snapshot[TOUCH_CHANNEL_COUNT][TOUCH_HISTORY_COUNT];
    portENTER_CRITICAL(&history_lock);
    const size_t count = history_count;
    const size_t oldest = (next_sample + TOUCH_HISTORY_COUNT - count) % TOUCH_HISTORY_COUNT;
    for (size_t i = 0; i < count; ++i) {
        const size_t index = (oldest + i) % TOUCH_HISTORY_COUNT;
        for (size_t pad = 0; pad < TOUCH_CHANNEL_COUNT; ++pad) {
            snapshot[pad][i] = history[pad][index];
        }
    }
    portEXIT_CRITICAL(&history_lock);

    if (count == 0) {
        httpd_resp_set_status(req, "503 Service Unavailable");
        return httpd_resp_sendstr(req, "Waiting for touch sensor readings.");
    }

    // Allow ten digits and a comma per reading, plus the channel metadata.
    char json[TOUCH_CHANNEL_COUNT * (TOUCH_HISTORY_COUNT * 11 + 40) + 48];
    size_t used = snprintf(json, sizeof(json), "{\"sampleRate\":%d,\"channels\":[", TOUCH_PLOT_HZ);
    for (size_t pad = 0; pad < TOUCH_CHANNEL_COUNT; ++pad) {
        used += snprintf(json + used, sizeof(json) - used, "%s{\"gpio\":%d,\"samples\":[",
                         pad ? "," : "", gpios[pad]);
        for (size_t i = 0; i < count; ++i) {
            used += snprintf(json + used, sizeof(json) - used, "%s%" PRIu32, i ? "," : "", snapshot[pad][i]);
        }
        json[used++] = ']';
        json[used++] = '}';
    }
    json[used++] = ']';
    json[used++] = '}';
    httpd_resp_set_type(req, "application/json");
    httpd_resp_set_hdr(req, "Cache-Control", "no-store");
    return httpd_resp_send(req, json, used);
}
