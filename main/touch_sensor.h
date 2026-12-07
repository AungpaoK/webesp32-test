#pragma once

#include "esp_http_server.h"

esp_err_t dashboard_touch_start(void);
esp_err_t dashboard_touch_get_handler(httpd_req_t *req);
