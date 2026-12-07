set(requires esp-tls nvs_flash esp_netif esp_http_server esp_app_format)
set(sources main.c)
set(embedded_files web_ui.html)
idf_build_get_property(target IDF_TARGET)

if(${target} STREQUAL "linux")
    list(APPEND requires esp_stubs protocol_examples_common)
else()
    list(APPEND requires esp_wifi esp_eth app_update esp_https_server esp_hw_support)
    foreach(tls_file server-cert.pem server-key.pem)
        if(NOT EXISTS "${COMPONENT_DIR}/tls/${tls_file}")
            message(FATAL_ERROR "Generate dashboard TLS files with python scripts/generate_dashboard_tls.py ESP32_ADDRESS. See README.md.")
        endif()
        list(APPEND embedded_files "tls/${tls_file}")
    endforeach()
endif()

if(target STREQUAL "esp32")
    list(APPEND requires esp_driver_touch_sens)
    list(APPEND sources touch_sensor.c)
endif()

idf_component_register(SRCS ${sources}
                    INCLUDE_DIRS "."
                    EMBED_TXTFILES ${embedded_files}
                    PRIV_REQUIRES ${requires})
