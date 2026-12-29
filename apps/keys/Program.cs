using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;

namespace EchoKeys
{
    /// <summary>
    /// Tells Echo when one of the keys chosen as a shortcut goes down or up, also while a game has
    /// the focus. It listens with Raw Input: keys still reach the active program, there is no
    /// keyboard hook, nothing is injected and nothing is stored. Other keys are dropped at once.
    ///
    /// Echo writes "watch 13 57373 m4" (scan codes, 0xE000 added for extended keys, m3 to m5 for
    /// mouse buttons). The answers are "d 13" and "u 13". The program ends when Echo does.
    ///
    /// "reserve 8 41" asks Windows to keep a combination for Echo (Alt 1, Ctrl 2, Shift 4, Windows
    /// 8, then the scan code); "reserve" alone gives it back. The answer is "reserved 1" or
    /// "reserved 0", and "o" for each press. Windows then lets Echo take the keyboard.
    /// </summary>
    internal static class Program
    {
        private const uint WmInput = 0x00FF;
        private const uint WmApply = 0x8001;
        private const uint WmReserve = 0x8002;
        private const uint WmHotKey = 0x0312;
        private const uint WmClose = 0x0010;
        private const uint WmDestroy = 0x0002;
        private const uint RidInput = 0x10000003;
        private const uint RidevRemove = 0x00000001;
        private const uint RidevInputSink = 0x00000100;
        private const uint RimTypeMouse = 0;
        private const uint RimTypeKeyboard = 1;
        private const uint MapToVirtualKey = 3;
        private const uint MapToExtendedScanCode = 4;
        private const uint ModNoRepeat = 0x4000;
        private const uint AnyProcess = 0xFFFFFFFF;
        private const int HotKeyId = 1;
        private const int ExtendedKey = 0xE000;
        private const int MouseBase = 0x10000;
        private static readonly IntPtr MessageOnlyParent = new IntPtr(-3);

        private static readonly WindowProc Procedure = HandleMessage;
        private static readonly object Gate = new object();
        private static HashSet<int> requested = new HashSet<int>();
        private static HashSet<int> watched = new HashSet<int>();
        private static readonly HashSet<int> Down = new HashSet<int>();
        private static TextWriter output = TextWriter.Null;

        private static void Main()
        {
            output = new StreamWriter(Console.OpenStandardOutput()) { AutoFlush = true, NewLine = "\n" };

            var windowClass = new WindowClass
            {
                Procedure = Marshal.GetFunctionPointerForDelegate(Procedure),
                Instance = GetModuleHandle(null),
                Name = "EchoKeys",
            };
            RegisterClass(ref windowClass);
            IntPtr window = CreateWindowEx(
                0, "EchoKeys", "EchoKeys", 0, 0, 0, 0, 0,
                MessageOnlyParent, IntPtr.Zero, windowClass.Instance, IntPtr.Zero);
            if (window == IntPtr.Zero) return;

            var reader = new Thread(() => ReadCommands(window)) { IsBackground = true };
            reader.Start();
            output.WriteLine("ready");

            while (GetMessage(out Message message, IntPtr.Zero, 0, 0) > 0)
            {
                DispatchMessage(ref message);
            }
        }

        private static void ReadCommands(IntPtr window)
        {
            var input = new StreamReader(Console.OpenStandardInput());
            string? line;
            while ((line = input.ReadLine()) != null)
            {
                string[] parts = line.Split(new[] { ' ' }, StringSplitOptions.RemoveEmptyEntries);
                if (parts.Length > 0 && parts[0] == "reserve")
                {
                    int modifiers = 0, scanCode = 0;
                    if (parts.Length == 3)
                    {
                        int.TryParse(parts[1], NumberStyles.None, CultureInfo.InvariantCulture, out modifiers);
                        int.TryParse(parts[2], NumberStyles.None, CultureInfo.InvariantCulture, out scanCode);
                    }
                    PostMessage(window, WmReserve, new IntPtr(modifiers), new IntPtr(scanCode));
                    continue;
                }
                if (parts.Length == 0 || parts[0] != "watch") continue;
                var keys = new HashSet<int>();
                for (int i = 1; i < parts.Length; i++)
                {
                    bool isMouse = parts[i][0] == 'm';
                    string digits = isMouse ? parts[i].Substring(1) : parts[i];
                    if (int.TryParse(digits, NumberStyles.None, CultureInfo.InvariantCulture, out int code))
                    {
                        keys.Add(isMouse ? MouseBase + code : code);
                    }
                }
                lock (Gate) requested = keys;
                PostMessage(window, WmApply, IntPtr.Zero, IntPtr.Zero);
            }
            // Echo has ended.
            PostMessage(window, WmClose, IntPtr.Zero, IntPtr.Zero);
        }

        private static IntPtr HandleMessage(IntPtr window, uint message, IntPtr wParam, IntPtr lParam)
        {
            switch (message)
            {
                case WmInput:
                    ReadInput(lParam);
                    break;
                case WmApply:
                    lock (Gate) watched = requested;
                    Down.IntersectWith(watched);
                    // Without an assigned key, Windows sends nothing here at all.
                    bool hasMouse = false, hasKeyboard = false;
                    foreach (int key in watched)
                    {
                        if (key >= MouseBase) hasMouse = true;
                        else hasKeyboard = true;
                    }
                    Listen(window, 6, hasKeyboard);
                    Listen(window, 2, hasMouse);
                    output.WriteLine("watching " + watched.Count.ToString(CultureInfo.InvariantCulture));
                    return IntPtr.Zero;
                case WmReserve:
                    Reserve(window, (uint)wParam.ToInt64(), (uint)lParam.ToInt64());
                    return IntPtr.Zero;
                case WmHotKey:
                    // Only the program that got the key may take the keyboard, or pass that on.
                    AllowSetForegroundWindow(AnyProcess);
                    Write("o");
                    return IntPtr.Zero;
                case WmDestroy:
                    PostQuitMessage(0);
                    return IntPtr.Zero;
            }
            return DefWindowProc(window, message, wParam, lParam);
        }

        private static void Reserve(IntPtr window, uint modifiers, uint scanCode)
        {
            UnregisterHotKey(window, HotKeyId);
            if (modifiers == 0 || scanCode == 0) return;
            uint key = MapVirtualKey(scanCode, MapToVirtualKey);
            bool isReserved = key != 0 && RegisterHotKey(window, HotKeyId, modifiers | ModNoRepeat, key);
            Write(isReserved ? "reserved 1" : "reserved 0");
        }

        private static void Listen(IntPtr window, ushort usage, bool isOn)
        {
            var device = new RawInputDevice
            {
                UsagePage = 1,
                Usage = usage,
                Flags = isOn ? RidevInputSink : RidevRemove,
                Target = isOn ? window : IntPtr.Zero,
            };
            RegisterRawInputDevices(new[] { device }, 1, (uint)Marshal.SizeOf(typeof(RawInputDevice)));
        }

        private static void ReadInput(IntPtr handle)
        {
            uint size = (uint)Marshal.SizeOf(typeof(RawInput));
            uint headerSize = (uint)Marshal.SizeOf(typeof(RawInputHeader));
            uint read = GetRawInputData(handle, RidInput, out RawInput input, ref size, headerSize);
            if (read == uint.MaxValue || read == 0) return;

            if (input.Header.Type == RimTypeKeyboard)
            {
                // 0xFF marks the extra events Windows adds around some keys.
                if (input.Data.Keyboard.VirtualKey == 0xFF) return;
                bool isExtended = (input.Data.Keyboard.Flags & 2) != 0;
                bool isUp = (input.Data.Keyboard.Flags & 1) != 0;
                int key = input.Data.Keyboard.MakeCode + (isExtended ? ExtendedKey : 0);
                // Some programmable keyboards name the key without saying where it is.
                if (input.Data.Keyboard.MakeCode == 0)
                {
                    key = (int)MapVirtualKey(input.Data.Keyboard.VirtualKey, MapToExtendedScanCode);
                }
                Report(key, !isUp);
            }
            else if (input.Header.Type == RimTypeMouse)
            {
                ushort flags = input.Data.Mouse.ButtonFlags;
                if ((flags & 0x0010) != 0) Report(MouseBase + 3, true);
                if ((flags & 0x0020) != 0) Report(MouseBase + 3, false);
                int side = input.Data.Mouse.ButtonData == 2 ? 5 : 4;
                if ((flags & 0x0040) != 0) Report(MouseBase + side, true);
                if ((flags & 0x0080) != 0) Report(MouseBase + side, false);
            }
        }

        private static void Report(int key, bool isDown)
        {
            if (!watched.Contains(key)) return;
            // A held key repeats; only the first press counts.
            if (isDown ? !Down.Add(key) : !Down.Remove(key)) return;
            string name = key >= MouseBase
                ? "m" + (key - MouseBase).ToString(CultureInfo.InvariantCulture)
                : key.ToString(CultureInfo.InvariantCulture);
            Write((isDown ? "d " : "u ") + name);
        }

        private static void Write(string line)
        {
            try
            {
                output.WriteLine(line);
            }
            catch (IOException)
            {
                PostQuitMessage(0);
            }
        }

        private delegate IntPtr WindowProc(IntPtr window, uint message, IntPtr wParam, IntPtr lParam);

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        private struct WindowClass
        {
            public uint Style;
            public IntPtr Procedure;
            public int ClassExtra;
            public int WindowExtra;
            public IntPtr Instance;
            public IntPtr Icon;
            public IntPtr Cursor;
            public IntPtr Background;
            [MarshalAs(UnmanagedType.LPWStr)] public string? MenuName;
            [MarshalAs(UnmanagedType.LPWStr)] public string Name;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct Message
        {
            public IntPtr Window;
            public uint Id;
            public IntPtr WParam;
            public IntPtr LParam;
            public uint Time;
            public int X;
            public int Y;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct RawInputDevice
        {
            public ushort UsagePage;
            public ushort Usage;
            public uint Flags;
            public IntPtr Target;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct RawInputHeader
        {
            public uint Type;
            public uint Size;
            public IntPtr Device;
            public IntPtr WParam;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct RawKeyboard
        {
            public ushort MakeCode;
            public ushort Flags;
            public ushort Reserved;
            public ushort VirtualKey;
            public uint Message;
            public uint ExtraInformation;
        }

        [StructLayout(LayoutKind.Explicit)]
        private struct RawMouse
        {
            [FieldOffset(0)] public ushort Flags;
            [FieldOffset(4)] public ushort ButtonFlags;
            [FieldOffset(6)] public ushort ButtonData;
            [FieldOffset(8)] public uint RawButtons;
            [FieldOffset(12)] public int LastX;
            [FieldOffset(16)] public int LastY;
            [FieldOffset(20)] public uint ExtraInformation;
        }

        [StructLayout(LayoutKind.Explicit)]
        private struct RawInputData
        {
            [FieldOffset(0)] public RawMouse Mouse;
            [FieldOffset(0)] public RawKeyboard Keyboard;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct RawInput
        {
            public RawInputHeader Header;
            public RawInputData Data;
        }

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern ushort RegisterClass(ref WindowClass windowClass);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern IntPtr CreateWindowEx(
            uint extendedStyle, string className, string title, uint style, int x, int y, int width,
            int height, IntPtr parent, IntPtr menu, IntPtr instance, IntPtr parameter);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern IntPtr DefWindowProc(IntPtr window, uint message, IntPtr wParam, IntPtr lParam);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern int GetMessage(out Message message, IntPtr window, uint first, uint last);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern IntPtr DispatchMessage(ref Message message);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern bool PostMessage(IntPtr window, uint message, IntPtr wParam, IntPtr lParam);

        [DllImport("user32.dll")]
        private static extern void PostQuitMessage(int exitCode);

        [DllImport("user32.dll", SetLastError = true)]
        private static extern bool RegisterRawInputDevices(RawInputDevice[] devices, uint count, uint size);

        [DllImport("user32.dll", SetLastError = true)]
        private static extern uint GetRawInputData(
            IntPtr handle, uint command, out RawInput data, ref uint size, uint headerSize);

        [DllImport("user32.dll", SetLastError = true)]
        private static extern bool RegisterHotKey(IntPtr window, int id, uint modifiers, uint virtualKey);

        [DllImport("user32.dll", SetLastError = true)]
        private static extern bool UnregisterHotKey(IntPtr window, int id);

        [DllImport("user32.dll")]
        private static extern bool AllowSetForegroundWindow(uint processId);

        [DllImport("user32.dll")]
        private static extern uint MapVirtualKey(uint code, uint mapType);

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
        private static extern IntPtr GetModuleHandle(string? name);
    }
}
