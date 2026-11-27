// Tiny stand-in for Open-Meteo (and blank map tiles) used only by the browser tests.
import http from "node:http";
const port = Number(process.argv[2] || 3199);
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mN8+v9/PQAJYwN6HJ3TXAAAAABJRU5ErkJggg==", "base64");
http
  .createServer((req, res) => {
    const url = new URL(req.url, "http://x");
    if (url.pathname === "/health") return res.end("ok");
    if (url.pathname.startsWith("/tiles/")) {
      res.writeHead(200, { "Content-Type": "image/png", "Access-Control-Allow-Origin": "*" });
      return res.end(png);
    }
    if (url.pathname === "/v1/forecast") {
      const tz = url.searchParams.get("timezone") || "UTC";
      const today = new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date());
      const day = (n) => new Date(Date.parse(today + "T00:00:00Z") + n * 86400000).toISOString().slice(0, 10);
      const time = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(day);
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(
        JSON.stringify({
          latitude: Number(url.searchParams.get("latitude")),
          longitude: Number(url.searchParams.get("longitude")),
          daily: {
            time,
            weather_code: [0, 1, 2, 3, 61, 63, 65, 0, 1, 2],
            temperature_2m_min: [5, -1.5, 4, 6, 7, 8, 6, 5, 4, 3],
            temperature_2m_max: [14, 9, 12, 15, 16, 37, 18, 17, 16, 15],
            precipitation_sum: [0, 0, 0, 1, 4, 10, 32.5, 0, 0, 0],
            precipitation_probability_max: [0, 5, 10, 30, 60, 70, 95, 10, 5, 0],
            wind_speed_10m_max: [10, 12, 14, 15, 20, 25, 45, 10, 8, 6],
            wind_gusts_10m_max: [20, 25, 30, 32, 40, 50, 75, 20, 18, 15],
          },
        }),
      );
    }
    if (url.pathname === "/v1/archive") {
      // A plain temperate year: coldest in January, warmest in July, frost on winter nights.
      const year = Number((url.searchParams.get("start_date") || "2025-01-01").slice(0, 4));
      const time = [], tmin = [], tmax = [], tmean = [];
      for (let d = new Date(Date.UTC(year, 0, 1)); d.getUTCFullYear() === year; d = new Date(d.getTime() + 86400000)) {
        const doy = (d.getTime() - Date.UTC(year, 0, 1)) / 86400000;
        const mean = 11 - 9 * Math.cos(((doy - 15) / 365) * 2 * Math.PI);
        time.push(d.toISOString().slice(0, 10));
        tmean.push(Math.round(mean * 10) / 10);
        tmin.push(Math.round((mean - 4.5) * 10) / 10);
        tmax.push(Math.round((mean + 4.5) * 10) / 10);
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ daily: { time, temperature_2m_min: tmin, temperature_2m_max: tmax, temperature_2m_mean: tmean } }));
    }
    res.writeHead(404).end();
  })
  .listen(port, "127.0.0.1");
