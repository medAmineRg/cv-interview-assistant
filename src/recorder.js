import { spawn } from "child_process";
import path from "path";
import os from "os";
import readline from "readline";
import { RECORD_SAMPLE_RATE } from "./config.js";

function waitForEnter(prompt) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question(prompt, () => {
      rl.close();
      resolve();
    });
  });
}

export async function recordAudio() {
  const tmpFile = path.join(os.tmpdir(), `cv_assistant_${Date.now()}.wav`);
  const escapedPath = tmpFile.replace(/\\/g, "\\\\");

  await waitForEnter("\n🎤 Appuyez sur [Entree] pour commencer l'enregistrement...");

  console.log("⏺  Enregistrement en cours... Appuyez sur [Entree] pour arreter.");

  // Use PowerShell with .NET WasapiCapture (NAudio-free approach via WinRT)
  // Falls back to System.Speech if needed
  const psScript = `
Add-Type -AssemblyName System.Windows.Forms
Add-Type @"
using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;

public class AudioCapture {
    [DllImport("ole32.dll")]
    static extern int CoInitializeEx(IntPtr reserved, int coInit);

    [DllImport("winmm.dll")]
    static extern int waveInGetNumDevs();

    [DllImport("winmm.dll", EntryPoint = "waveInOpen")]
    static extern int waveInOpen(out IntPtr handle, int deviceId, byte[] format, IntPtr callback, IntPtr instance, int flags);

    [DllImport("winmm.dll")]
    static extern int waveInPrepareHeader(IntPtr handle, IntPtr header, int size);

    [DllImport("winmm.dll")]
    static extern int waveInUnprepareHeader(IntPtr handle, IntPtr header, int size);

    [DllImport("winmm.dll")]
    static extern int waveInAddBuffer(IntPtr handle, IntPtr header, int size);

    [DllImport("winmm.dll")]
    static extern int waveInStart(IntPtr handle);

    [DllImport("winmm.dll")]
    static extern int waveInStop(IntPtr handle);

    [DllImport("winmm.dll")]
    static extern int waveInReset(IntPtr handle);

    [DllImport("winmm.dll")]
    static extern int waveInClose(IntPtr handle);

    const int WAVE_MAPPER = -1;
    const int CALLBACK_NULL = 0;
    const int WHDR_DONE = 1;

    static IntPtr hWaveIn;
    static MemoryStream audioStream;
    static bool recording;
    static int sampleRate;
    static short channels;
    static short bitsPerSample;

    public static bool Start(int rate) {
        sampleRate = rate;
        channels = 1;
        bitsPerSample = 16;
        audioStream = new MemoryStream();
        recording = true;

        int devCount = waveInGetNumDevs();
        if (devCount == 0) {
            Console.Error.WriteLine("No audio input devices found");
            return false;
        }

        // WAVEFORMATEX structure
        byte[] fmt = new byte[18];
        BitConverter.GetBytes((short)1).CopyTo(fmt, 0);           // wFormatTag = PCM
        BitConverter.GetBytes(channels).CopyTo(fmt, 2);            // nChannels
        BitConverter.GetBytes(sampleRate).CopyTo(fmt, 4);          // nSamplesPerSec
        int blockAlign = channels * bitsPerSample / 8;
        int avgBytes = sampleRate * blockAlign;
        BitConverter.GetBytes(avgBytes).CopyTo(fmt, 8);            // nAvgBytesPerSec
        BitConverter.GetBytes((short)blockAlign).CopyTo(fmt, 12);  // nBlockAlign
        BitConverter.GetBytes(bitsPerSample).CopyTo(fmt, 14);      // wBitsPerSample
        BitConverter.GetBytes((short)0).CopyTo(fmt, 16);           // cbSize

        int result = waveInOpen(out hWaveIn, WAVE_MAPPER, fmt, IntPtr.Zero, IntPtr.Zero, CALLBACK_NULL);
        if (result != 0) {
            Console.Error.WriteLine("waveInOpen failed: " + result);
            return false;
        }

        // Start recording thread
        Thread t = new Thread(() => RecordLoop());
        t.IsBackground = true;
        t.Start();

        result = waveInStart(hWaveIn);
        if (result != 0) {
            Console.Error.WriteLine("waveInStart failed: " + result);
            return false;
        }
        return true;
    }

    static void RecordLoop() {
        int bufSize = sampleRate * 2;  // 1 second of 16-bit mono
        while (recording) {
            IntPtr bufPtr = Marshal.AllocHGlobal(bufSize);

            // WAVEHDR structure (32 bytes on x86, 48 bytes on x64)
            int hdrSize = IntPtr.Size == 8 ? 48 : 32;
            IntPtr hdrPtr = Marshal.AllocHGlobal(hdrSize);
            for (int i = 0; i < hdrSize; i++) Marshal.WriteByte(hdrPtr, i, 0);
            Marshal.WriteIntPtr(hdrPtr, 0, bufPtr);                         // lpData
            Marshal.WriteInt32(hdrPtr, IntPtr.Size, bufSize);               // dwBufferLength
            Marshal.WriteInt32(hdrPtr, IntPtr.Size + 8, 0);                 // dwFlags

            waveInPrepareHeader(hWaveIn, hdrPtr, hdrSize);
            waveInAddBuffer(hWaveIn, hdrPtr, hdrSize);

            // Wait for buffer to fill
            while (recording) {
                int flags = Marshal.ReadInt32(hdrPtr, IntPtr.Size + 8);
                if ((flags & WHDR_DONE) != 0) break;
                Thread.Sleep(50);
            }

            int bytesRecorded = Marshal.ReadInt32(hdrPtr, IntPtr.Size + 4); // dwBytesRecorded
            if (bytesRecorded > 0) {
                byte[] data = new byte[bytesRecorded];
                Marshal.Copy(bufPtr, data, 0, bytesRecorded);
                lock (audioStream) {
                    audioStream.Write(data, 0, data.Length);
                }
            }

            waveInUnprepareHeader(hWaveIn, hdrPtr, hdrSize);
            Marshal.FreeHGlobal(bufPtr);
            Marshal.FreeHGlobal(hdrPtr);
        }
    }

    public static void StopAndSave(string filename) {
        recording = false;
        Thread.Sleep(200);
        waveInStop(hWaveIn);
        waveInReset(hWaveIn);
        waveInClose(hWaveIn);

        byte[] audioData;
        lock (audioStream) {
            audioData = audioStream.ToArray();
        }

        // Write WAV file
        using (var fs = new FileStream(filename, FileMode.Create)) {
            int blockAlign = channels * bitsPerSample / 8;
            int dataSize = audioData.Length;
            int fileSize = 36 + dataSize;

            // RIFF header
            fs.Write(System.Text.Encoding.ASCII.GetBytes("RIFF"), 0, 4);
            fs.Write(BitConverter.GetBytes(fileSize), 0, 4);
            fs.Write(System.Text.Encoding.ASCII.GetBytes("WAVE"), 0, 4);
            // fmt chunk
            fs.Write(System.Text.Encoding.ASCII.GetBytes("fmt "), 0, 4);
            fs.Write(BitConverter.GetBytes(16), 0, 4);
            fs.Write(BitConverter.GetBytes((short)1), 0, 2);
            fs.Write(BitConverter.GetBytes(channels), 0, 2);
            fs.Write(BitConverter.GetBytes(sampleRate), 0, 4);
            fs.Write(BitConverter.GetBytes(sampleRate * blockAlign), 0, 4);
            fs.Write(BitConverter.GetBytes((short)blockAlign), 0, 2);
            fs.Write(BitConverter.GetBytes(bitsPerSample), 0, 2);
            // data chunk
            fs.Write(System.Text.Encoding.ASCII.GetBytes("data"), 0, 4);
            fs.Write(BitConverter.GetBytes(dataSize), 0, 4);
            fs.Write(audioData, 0, dataSize);
        }
        Console.WriteLine("Saved " + audioData.Length + " bytes of audio");
    }
}
"@

if ([AudioCapture]::Start(${RECORD_SAMPLE_RATE})) {
    [Console]::ReadLine()
    [AudioCapture]::StopAndSave("${escapedPath}")
} else {
    Write-Error "Failed to start recording"
    exit 1
}
`;

  const ps = spawn("powershell.exe", ["-NoProfile", "-Command", psScript], {
    stdio: ["pipe", "pipe", "pipe"],
  });

  let stderr = "";
  ps.stderr.on("data", (d) => (stderr += d.toString()));
  ps.stdout.on("data", (d) => process.stderr.write(d)); // show debug output

  // Wait for PowerShell to start recording
  await new Promise((resolve) => setTimeout(resolve, 1000));

  await waitForEnter("");

  // Send Enter to PowerShell to stop recording
  ps.stdin.write("\n");
  ps.stdin.end();

  // Wait for process to finish
  await new Promise((resolve, reject) => {
    ps.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`Recording failed (code ${code}): ${stderr}`));
    });
    ps.on("error", reject);
  });

  return tmpFile;
}
