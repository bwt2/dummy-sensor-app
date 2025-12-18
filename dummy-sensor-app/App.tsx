import React, { useEffect, useRef, useState } from "react";
import { View, Pressable, Text, Alert } from "react-native";
import { Accelerometer, Gyroscope, Magnetometer } from "expo-sensors";
import { File, Paths } from "expo-file-system";
import { fetch } from "expo/fetch";
import "./global.css";

type Vec3 = { x: number; y: number; z: number };
type Sample = { t: number; accel: Vec3; gyro: Vec3; mag: Vec3 };

const SAMPLE_MS = 20; // 50Hz unified sampling
const UPLOAD_URL = "http://192.168.0.231:8000/upload"; // <-- change me

function toCsv(samples: Sample[]) {
  const header = "t,ax,ay,az,gx,gy,gz,mx,my,mz";
  const rows = samples.map((s) =>
    [
      s.t,
      s.accel.x,
      s.accel.y,
      s.accel.z,
      s.gyro.x,
      s.gyro.y,
      s.gyro.z,
      s.mag.x,
      s.mag.y,
      s.mag.z,
    ].join(",")
  );
  return [header, ...rows].join("\n");
}

async function writeCsvToCache(csv: string) {
  try {
    const file = new File(Paths.cache, `imu_${Date.now()}.csv`);
    file.create();
    file.write(csv);
    return file.uri;
  } catch (error) {
    console.error(error);
  }
}

async function uploadCsvFile(uri: string) {
  const file = new File(uri);

  const form = new FormData();
  form.append("file", file, "imu.csv");

  const res = await fetch(UPLOAD_URL, {
    method: "POST",
    body: form,
  });

  if (!res.ok) throw new Error(`Upload failed: ${res.status}`);
  return await res.text();
}

export default function App() {
  const [isRecording, setIsRecording] = useState(false);
  const [status, setStatus] = useState<"idle" | "recording" | "uploading">(
    "idle"
  );

  // latest values from each sensor (updated asynchronously)
  const latest = useRef<{ accel?: Vec3; gyro?: Vec3; mag?: Vec3 }>({});

  // merged samples buffer
  const samplesRef = useRef<Sample[]>([]);

  // subscriptions + sampler timer
  const accelSub = useRef<any>(null);
  const gyroSub = useRef<any>(null);
  const magSub = useRef<any>(null);
  const sampleTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  const start = async () => {
    Accelerometer.setUpdateInterval(SAMPLE_MS);
    Gyroscope.setUpdateInterval(SAMPLE_MS);
    Magnetometer.setUpdateInterval(SAMPLE_MS);

    // reset buffers
    samplesRef.current = [];
    latest.current = {};

    accelSub.current = Accelerometer.addListener((a) => {
      latest.current.accel = { x: a.x, y: a.y, z: a.z };
    });
    gyroSub.current = Gyroscope.addListener((g) => {
      latest.current.gyro = { x: g.x, y: g.y, z: g.z };
    });
    magSub.current = Magnetometer.addListener((m) => {
      latest.current.mag = { x: m.x, y: m.y, z: m.z };
    });

    // unified sampling: every tick, capture latest values into one row
    sampleTimer.current = setInterval(() => {
      const t = Date.now();
      const { accel, gyro, mag } = latest.current;
      if (!accel || !gyro || !mag) return; // wait until all have at least 1 value
      samplesRef.current.push({ t, accel, gyro, mag });
    }, SAMPLE_MS);
  };

  const stopSensors = () => {
    accelSub.current?.remove?.();
    gyroSub.current?.remove?.();
    magSub.current?.remove?.();
    accelSub.current = gyroSub.current = magSub.current = null;

    if (sampleTimer.current) clearInterval(sampleTimer.current);
    sampleTimer.current = null;
  };

  const stopAndUpload = async () => {
    stopSensors();

    const samples = samplesRef.current;
    if (samples.length === 0) {
      Alert.alert("No data", "No samples recorded.");
      return;
    }

    setStatus("uploading");
    try {
      const csv = toCsv(samples);
      const uri = await writeCsvToCache(csv);
      let resp = "";
      if (uri) {
        resp = await uploadCsvFile(uri);
      } else {
        throw new Error("wtf");
      }

      Alert.alert("Uploaded!", `Samples: ${samples.length}\n${resp.slice(0, 200)}`);
    } catch (e: any) {
      Alert.alert("Upload failed", e?.message ?? String(e));
    } finally {
      setStatus("idle");
    }
  };

  const toggle = async () => {
    if (isRecording) {
      setIsRecording(false);
      await stopAndUpload();
    } else {
      setIsRecording(true);
      setStatus("recording");
      try {
        await start();
      } catch (e: any) {
        setIsRecording(false);
        setStatus("idle");
        Alert.alert("Start failed", e?.message ?? String(e));
      }
    }
  };

  useEffect(() => {
    return () => {
      // cleanup if app closes while recording
      stopSensors();
    };
  }, []);

  return (
    <View className="flex-1 bg-gray-600 items-center justify-center px-6">
      <Pressable
        onPress={toggle}
        disabled={status === "uploading"}
        className={[
          "rounded-full items-center justify-center p-10",
          status === "uploading" ? "bg-gray-500" : isRecording ? "bg-red-600" : "bg-gray-800",
          "active:opacity-80",
        ].join(" ")}
      >
        <Text className="text-white text-xl font-semibold">
          {status === "uploading"
            ? "Uploading…"
            : isRecording
              ? "Stop & Upload"
              : "Record"}
        </Text>
      </Pressable>

      <Text className="text-white mt-4">
        {status === "recording" ? "Recording sensors…" : status === "uploading" ? "Uploading…" : "Idle"}
      </Text>
    </View>
  );
}
