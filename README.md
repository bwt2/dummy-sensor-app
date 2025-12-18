Expo Go app - to record IMU
```
cd dummy-sensor-app
pnpm install
pnpm start
```

Dummy server - to save IMU data
```
cd imu-upload
uv run fastapi run main.py
```

Run view.ipynb for visualization
