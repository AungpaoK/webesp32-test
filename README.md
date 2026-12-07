| Supported Targets | ESP32 | ESP32-C2 | ESP32-C3 | ESP32-C5 | ESP32-C6 | ESP32-C61 | ESP32-H2 | ESP32-P4 | ESP32-S2 | ESP32-S3 | Linux |
| ----------------- | ----- | -------- | -------- | -------- | -------- | --------- | -------- | -------- | -------- | -------- | ----- |

# Simple HTTPD Server Example

The Example consists of HTTPD server demo with demonstration of URI handling :
    1. URI \hello for GET command returns "Hello World!" message
    2. URI \echo for POST command echoes back the POSTed message
    3. URI \sse for GET command sends a message to client every second

## User Callback

The example includes a simple user callback that can be used to get the SSL context (connection information) when the server is being initialized. To enable the user callback, set `CONFIG_EXAMPLE_ENABLE_HTTPS_USER_CALLBACK` to `y` in the project configuration menu.

## Server-Sent Events (SSE)

The example also includes a simple SSE handler (having endpoint \sse), which sends a message to the client every second. To enable SSE, set `CONFIG_EXAMPLE_ENABLE_SSE_HANDLER` to `y` in the project configuration menu.

## How to use example

### Hardware Required

* A development board with ESP32/ESP32-S2/ESP32-C3 SoC (e.g., ESP32-DevKitC, ESP-WROVER-KIT, etc.)
* A USB cable for power supply and programming

### Configure the project

```
idf.py menuconfig
```
* Open the project configuration menu (`idf.py menuconfig`) to configure Wi-Fi or Ethernet. See "Establishing Wi-Fi or Ethernet Connection" section in [examples/protocols/README.md](../../README.md) for more details.

### Build and Flash

Build the project and flash it to the board, then run monitor tool to view serial output:

```
idf.py -p PORT flash monitor
```

(Replace PORT with the name of the serial port to use.)

(To exit the serial monitor, type ``Ctrl-]``.)

See the Getting Started Guide for full steps to configure and use ESP-IDF to build projects.

### Test the example :
        * run the test script : "python scripts/client.py \<IP\> \<port\> \<MSG\>"
            * the provided test script first does a GET \hello and displays the response
            * the script does a POST to \echo with the user input \<MSG\> and displays the response
        * or use curl (assuming IP is 192.168.43.130):
            1. "curl 192.168.43.130:80/hello"  - tests the GET "\hello" handler
            2. "curl -X POST --data-binary @anyfile 192.168.43.130:80/echo > tmpfile"
                * "anyfile" is the file being sent as request body and "tmpfile" is where the body of the response is saved
                * since the server echoes back the request body, the two files should be same, as can be confirmed using : "cmp anyfile tmpfile"
            3. "curl -X PUT -d "0" 192.168.43.130:80/ctrl" - disable /hello and /echo handlers
            4. "curl -X PUT -d "1" 192.168.43.130:80/ctrl" -  enable /hello and /echo handlers

## Example Output
```
I (9580) example_connect: - IPv4 address: 192.168.194.219
I (9580) example_connect: - IPv6 address: fe80:0000:0000:0000:266f:28ff:fe80:2c74, type: ESP_IP6_ADDR_IS_LINK_LOCAL
I (9590) example: Starting server on port: '80'
I (9600) example: Registering URI handlers
I (66450) example: Found header => Host: 192.168.194.219
I (66460) example: Request headers lost
```

## Troubleshooting
* If the server log shows "httpd_parse: parse_block: request URI/header too long", especially when handling POST requests, then you probably need to increase HTTPD_MAX_REQ_HDR_LEN, which you can find in the project configuration menu (`idf.py menuconfig`): Component config -> HTTP Server -> Max HTTP Request Header Length
## ESP32 dashboard

Open `https://ESP32_IP` in a browser to see the dashboard at `/`. Go to
`/status` and select **Check connection** to call the `/hello` endpoint.
`/about` describes the dashboard, and `/update` installs a firmware file from
your browser. ESP-IDF embeds these pages as `main/web_ui.html`.

After editing `frontend/src.jsx` or `frontend/index.html`, regenerate the embedded
page from the project root:

```sh
npm --prefix frontend ci
npm --prefix frontend run build
```

### HTTPS setup

In an ESP-IDF terminal, generate a certificate for the IP address you use to
reach the ESP32. Change the address in this example to match your board.

```powershell
python scripts/generate_dashboard_tls.py 192.168.1.53
Import-Certificate -FilePath main/tls/dashboard-ca.cer -CertStoreLocation Cert:\CurrentUser\Root
```

The second command trusts the local CA for your Windows account so browsers
using that trust store can verify the ESP32. Keep the same certificate files for
subsequent builds. If the ESP32 gets a different IP address, generate new
credentials and trust the new CA. Keep `main/tls/server-key.pem` and the built
firmware private because the firmware contains the key.

### First-time OTA setup

Set **Dashboard OTA token** under **Example Configuration** in `idf.py menuconfig`.
Use a unique token of at least 16 characters. On the first installation, run
`idf.py -p PORT flash` over USB to install the app and its two-slot partition table.
For a board already running the browser-upload firmware with a configured token,
upload the HTTPS build from its existing Update page, then reconnect using HTTPS.

### Update over Wi-Fi

1. After changing the dashboard, regenerate the embedded page and run `idf.py build`.
2. Open the ESP32 dashboard and select **Update**. Choose `build/simple.bin`,
   enter the OTA token, and select **Install update**.
3. Reload the dashboard after the ESP32 restarts.

The ESP32 writes each upload to the inactive slot and confirms the new firmware
after the dashboard starts.

### Touch sensor graphs

Connect a separate conductive pad or piece of foil to each touch input you want
to use (**GPIO27**, **GPIO33**, or **GPIO32**). The pad connects only to its
touch input. Open **Touch sensors** to see each pad's raw count and live graph.
The count falls when you touch the pad. The graphs show the latest four seconds
and refresh about five times per second.

