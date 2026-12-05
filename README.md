# Islamabad Weather Watch: Lab Assignment 3

A mini environmental monitoring Web GIS that shows the current weather at three places in Islamabad, built for the Web GIS Application course.

- **Assignment:** Lab Assignment 3: Developing a Mini Environmental Monitoring Web GIS
- **Student:** Muhammad Abdullah (FA23-BRG-040)
- **Stack:** MapLibre GL JS 5.24, Open-Meteo Forecast API, OpenFreeMap vector basemap, plain HTML, CSS and JavaScript, hosted on Vercel
- **Live application:** https://islamabad-weather-web-gis.vercel.app

## What it does

- Places three markers in Islamabad: Pir Sohawa (Margalla Hills), Faisal Mosque (E-8) and Lake View Park (Rawal Lake)
- Gets the current temperature, relative humidity and wind speed for all three places in one Open-Meteo request
- Colours each marker by temperature, from pale sage for the coolest reading to deep ink for the warmest
- Shows temperature, relative humidity and wind speed (with wind direction and sky condition) in a popup for each marker
- Lists the three places in a side panel; clicking one flies the map to it and opens its popup
- Refreshes every 15 minutes, with a Refresh button and a clear message if the API cannot be reached
- Light and dark themes that follow the device setting, and a phone layout

## API request

```
https://api.open-meteo.com/v1/forecast?latitude=33.7841,33.7300,33.6926&longitude=73.1102,73.0373,73.1216&current=temperature_2m,relative_humidity_2m,wind_speed_10m,wind_direction_10m,weather_code&timezone=Asia/Karachi
```

Open-Meteo returns a JSON array with one object per location, in the same order as the coordinates. No API key is needed.

## Project layout

```
public/index.html      page structure
public/app.js          locations, API request, colour ramp, markers and popups
public/styles.css      Wind Meadow palette, layout, markers and popups
public/theme-init.js   applies a saved theme before the page paints
public/favicon.svg     site icon
server.js              local server with the same security headers as production
vercel.json            static hosting from public/ and security headers
```

## Run locally

Node.js 20 or later:

```
npm run dev
```

Then open http://localhost:3000. The page needs an internet connection for MapLibre, the basemap and the Open-Meteo API.

## Data

Weather data by [Open-Meteo.com](https://open-meteo.com/), licensed under CC BY 4.0. Basemap by [OpenFreeMap](https://openfreemap.org/), © OpenMapTiles, data © OpenStreetMap contributors (ODbL). Location coordinates from OpenStreetMap.
