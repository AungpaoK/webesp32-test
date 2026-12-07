import { render } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";

function StatusPage() {
  const [checking, setChecking] = useState(false);
  const [message, setMessage] = useState("Ready to check.");

  async function checkConnection() {
    setChecking(true);
    setMessage("Checking…");
    try {
      const response = await fetch("/checkconnection", {
        cache: "no-store",
        signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      setMessage(await response.text());
    } catch {
      setMessage("The ESP32 didn’t respond successfully. Try again.");
    } finally {
      setChecking(false);
    }
  }

  return (
    <>
      <h1>Device status</h1>
      <p>Check that the device can respond to an HTTP request.</p>
      <button onClick={checkConnection} disabled={checking}>Check connection</button>
      <p role="status">{message}</p>
    </>
  );
}

function HomePage() {
  return (
    <>
      <h1>ESP32 dashboard</h1>
      <p>Open <a href="/status">device status</a> to check the connection.</p>
      <figure class="pinout">
        <img
          src="https://cdn.espboards.net/boards/nodemcu-32s/diagram-1600.png"
          alt="NodeMCU-32S pinout diagram"
          width="1600"
          loading="lazy"
        />
        <figcaption>
          NodeMCU-32S pinout by{" "}
          <a href="https://www.espboards.dev/esp32/nodemcu-32s/">ESPboards</a>,{" "}
          <a href="https://creativecommons.org/licenses/by-nc/4.0/">CC BY-NC 4.0</a>
        </figcaption>
      </figure>
    </>
  );
}

function AboutPage() {
  return (
    <>
      <h1>About</h1>
      <p>This dashboard is built with Preact and served by the ESP32.</p>
      <p><a href="/checkconnection">Open the raw /checkconnection response</a></p>
    </>
  );
}

function UpdatePage() {
  const [updating, setUpdating] = useState(false);
  const [message, setMessage] = useState("");

  async function refreshAfterRestart(bootId) {
    const deadline = performance.now() + 90000;
    while (performance.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      try {
        const response = await fetch("/api/version", {
          cache: "no-store",
          signal: AbortSignal.timeout(4000),
        });
        await response.text();
        if (response.ok && response.headers.get("X-ESP32-Boot-ID") !== bootId) {
          window.location.reload();
          return;
        }
      } catch {
        // The server is briefly unreachable while the ESP32 reboots.
      }
    }
    setMessage("The ESP32 did not reconnect at this address. Check its IP address and reload the page.");
    setUpdating(false);
  }

  async function installUpdate(event) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const file = fields.get("firmware");
    const token = fields.get("token");
    setUpdating(true);
    setMessage("Uploading firmware. Keep the ESP32 powered on.");
    try {
      const response = await fetch("/api/update", {
        method: "POST",
        headers: { "X-OTA-Token": token, "Content-Type": "application/octet-stream" },
        body: file,
      });
      const result = response.status === 404 ? "OTA is unavailable on this device." : await response.text();
      if (response.ok) {
        const bootId = response.headers.get("X-ESP32-Boot-ID");
        setMessage(bootId ? `${result} This page will refresh when it reconnects.` : result);
        if (bootId) await refreshAfterRestart(bootId);
        return;
      }
      setMessage(result);
    } catch {
      setMessage("The update response was lost. Check the device status before trying again.");
    }
    setUpdating(false);
  }

  return (
    <>
      <h1>Firmware update</h1>
      <p>Choose the <code>simple.bin</code> file from your firmware build.</p>
      <form class="update-form" onSubmit={installUpdate}>
        <label for="ota-firmware">Firmware file</label>
        <input id="ota-firmware" name="firmware" type="file" accept=".bin" required disabled={updating} />
        <label for="ota-token">OTA token</label>
        <input id="ota-token" name="token" type="password" required disabled={updating} />
        <button disabled={updating}>Install update</button>
      </form>
      {message && <p role="status">{message}</p>}
    </>
  );
}

function TouchPage() {
  const [trace, setTrace] = useState(null);
  const [status, setStatus] = useState("Waiting for touch sensor readings…");

  useEffect(() => {
    const stop = new AbortController();
    let timer;
    async function readSamples() {
      try {
        const response = await fetch("/api/touch", {
          cache: "no-store",
          signal: AbortSignal.any([stop.signal, AbortSignal.timeout(3000)]),
        });
        if (!response.ok) {
          setStatus(response.status === 404 ? "Touch sensor readings are unavailable on this device." : await response.text());
        } else {
          setTrace(await response.json());
          setStatus("");
        }
      } catch {
        if (!stop.signal.aborted) setStatus("Connection lost. Retrying…");
      } finally {
        if (!stop.signal.aborted) timer = setTimeout(readSamples, 200);
      }
    }
    readSamples();
    return () => {
      stop.abort();
      clearTimeout(timer);
    };
  }, []);

  return (
    <>
      <h1>Touch sensors</h1>
      <p>Touch a pad connected to GPIO27, GPIO33, or GPIO32. Its count drops when touched.</p>
      <div class="touch-charts">
        {trace?.channels.map(({ gpio, samples }) => (
          <section key={gpio}>
            <h2>GPIO{gpio}</h2>
            <p>{samples.at(-1) ?? "—"} touch counts</p>
            <SensorGraph samples={samples} sampleRate={trace.sampleRate} label={`GPIO${gpio} touch counts over the last four seconds`} />
          </section>
        ))}
      </div>
      {status && <p role="status">{status}</p>}
    </>
  );
}

function SensorGraph({ samples, sampleRate, label }) {
  const graph = useRef(null);
  const minimum = samples.length ? Math.min(...samples) : 0;
  const maximum = samples.length ? Math.max(...samples) : 0;
  const padding = Math.max(4, Math.ceil((24 - (maximum - minimum)) / 2));
  const bottom = minimum - padding;
  const top = maximum + padding;

  useEffect(() => {
    const canvas = graph.current;
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    ctx.strokeStyle = "#14624b";
    ctx.lineWidth = 3;
    ctx.beginPath();
    samples.forEach((sample, index) => {
      const age = (samples.length - 1 - index) / sampleRate;
      const x = canvas.width * (1 - age / 4);
      const y = canvas.height * (top - sample) / (top - bottom);
      if (index > 0) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    });
    ctx.stroke();
  }, [samples, sampleRate, bottom, top]);

  return (
    <div class="sensor-chart">
      <div class="sensor-scale" aria-hidden="true"><span>{top}</span><span>{bottom}</span></div>
      <canvas ref={graph} width="900" height="300" role="img" aria-label={label} />
      <div class="sensor-time" aria-hidden="true"><span>−4 s</span><span>Now</span></div>
    </div>
  );
}

const pages = [
  { path: "/", label: "Home", Component: HomePage },
  { path: "/status", label: "Status", Component: StatusPage },
  { path: "/touch", label: "Touch sensors", Component: TouchPage },
  { path: "/about", label: "About", Component: AboutPage },
  { path: "/update", label: "Update", Component: UpdatePage },
];

function App() {
  const currentPage = pages.find(({ path }) => path === window.location.pathname) ?? pages[0];
  const { Component } = currentPage;
  const [version, setVersion] = useState("…");

  useEffect(() => {
    async function readVersion() {
      try {
        const response = await fetch("/api/version", { signal: AbortSignal.timeout(5000) });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        setVersion((await response.text()).trim() || "Unavailable");
      } catch {
        setVersion("Unavailable");
      }
    }
    readVersion();
  }, []);


  return (
    <div class="dashboard">
      <nav aria-label="Dashboard">
        {pages.map(({ path, label }) => (
          <a key={path} href={path} aria-current={path === currentPage.path ? "page" : undefined}>
            {label}
          </a>
        ))}
        <p class="firmware-version">Firmware <strong>{version}</strong></p>
      </nav>
      <main>
        <Component />
      </main>
    </div>
  );
}

render(<App />, document.getElementById("app"));
