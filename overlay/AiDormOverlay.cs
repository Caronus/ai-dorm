using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net.Http;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Threading;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;
using WinForms = System.Windows.Forms;

namespace AiDormOverlay
{
    public struct RectF
    {
        public double X;
        public double Y;
        public double Width;
        public double Height;

        public bool Contains(double px, double py)
        {
            return px >= X && py >= Y && px < X + Width && py < Y + Height;
        }
    }

    public class OverlayArgs
    {
        public string Url = "http://127.0.0.1:18421/pet";
        public string ApiBase = "http://127.0.0.1:18421";
        public string Token = "";
        public int ParentPid = 0;
        public string DataDir = "";
        public double Scale = 1.0;
        public bool ClickThrough = false;
        public bool Topmost = true;
        public bool HasPos = false;
        public int StartX = 0;
        public int StartY = 0;

        public static OverlayArgs Parse(string[] args)
        {
            OverlayArgs cfg = new OverlayArgs();
            for (int i = 0; i < args.Length; i++)
            {
                string key = args[i];
                string val = (i + 1 < args.Length) ? args[i + 1] : null;
                if (val == null) continue;

                if (key == "--url") { cfg.Url = val; i++; }
                else if (key == "--api") { cfg.ApiBase = val.TrimEnd('/'); i++; }
                else if (key == "--token") { cfg.Token = val; i++; }
                else if (key == "--data-dir") { cfg.DataDir = val; i++; }
                else if (key == "--parent-pid")
                {
                    int pid;
                    if (int.TryParse(val, out pid)) cfg.ParentPid = pid;
                    i++;
                }
                else if (key == "--scale")
                {
                    double sc;
                    if (double.TryParse(val, System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out sc))
                    {
                        cfg.Scale = Math.Max(0.6, Math.Min(1.6, sc));
                    }
                    i++;
                }
                else if (key == "--click-through") { cfg.ClickThrough = (val == "1" || val.Equals("true", StringComparison.OrdinalIgnoreCase)); i++; }
                else if (key == "--topmost") { cfg.Topmost = !(val == "0" || val.Equals("false", StringComparison.OrdinalIgnoreCase)); i++; }
                else if (key == "--x")
                {
                    int x;
                    if (int.TryParse(val, out x)) { cfg.StartX = x; cfg.HasPos = true; }
                    i++;
                }
                else if (key == "--y")
                {
                    int y;
                    if (int.TryParse(val, out y)) { cfg.StartY = y; cfg.HasPos = true; }
                    i++;
                }
            }
            if (string.IsNullOrEmpty(cfg.DataDir))
            {
                cfg.DataDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), ".gemini", "antigravity", "ai-dorm");
            }
            return cfg;
        }
    }

    internal static class Native
    {
        public const int GWL_EXSTYLE = -20;
        public const int GWL_STYLE = -16;

        public const int WS_EX_TRANSPARENT = 0x00000020;
        public const int WS_EX_TOOLWINDOW = 0x00000080;
        public const int WS_EX_LAYERED = 0x00080000;
        public const int WS_EX_NOACTIVATE = 0x08000000;

        public const int LWA_ALPHA = 0x00000002;

        public const int WM_NCCALCSIZE = 0x0083;
        public const int WM_ERASEBKGND = 0x0014;
        public const int WM_STYLECHANGING = 0x007C;
        public const int WM_PARENTNOTIFY = 0x0210;
        public const int WM_LBUTTONDOWN = 0x0201;
        public const int WM_RBUTTONDOWN = 0x0204;

        public const uint SWP_NOSIZE = 0x0001;
        public const uint SWP_NOMOVE = 0x0002;
        public const uint SWP_NOZORDER = 0x0004;
        public const uint SWP_NOACTIVATE = 0x0010;
        public const uint SWP_FRAMECHANGED = 0x0020;

        public const int DWMWA_WINDOW_CORNER_PREFERENCE = 33;
        public const int DWMWCP_DONOTROUND = 1;

        [StructLayout(LayoutKind.Sequential)]
        public struct MARGINS
        {
            public int Left;
            public int Right;
            public int Top;
            public int Bottom;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct POINT
        {
            public int X;
            public int Y;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct RECT
        {
            public int Left;
            public int Top;
            public int Right;
            public int Bottom;
        }

        [DllImport("dwmapi.dll")]
        public static extern int DwmExtendFrameIntoClientArea(IntPtr hWnd, ref MARGINS pMarInset);

        [DllImport("dwmapi.dll")]
        public static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int attrValue, int attrSize);

        [DllImport("user32.dll", SetLastError = true)]
        public static extern int GetWindowLong(IntPtr hWnd, int nIndex);

        [DllImport("user32.dll", SetLastError = true)]
        public static extern int SetWindowLong(IntPtr hWnd, int nIndex, int dwNewLong);

        [DllImport("user32.dll", SetLastError = true)]
        public static extern bool SetLayeredWindowAttributes(IntPtr hwnd, uint crKey, byte bAlpha, uint dwFlags);

        [DllImport("user32.dll", SetLastError = true)]
        public static extern bool GetCursorPos(out POINT lpPoint);

        [DllImport("user32.dll", SetLastError = true)]
        public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);

        [DllImport("user32.dll", SetLastError = true)]
        public static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);

        [DllImport("user32.dll")]
        public static extern uint GetDpiForWindow(IntPtr hwnd);

        [DllImport("user32.dll")]
        public static extern bool SetForegroundWindow(IntPtr hWnd);
    }

    internal class DarkMenuColorTable : WinForms.ProfessionalColorTable
    {
        public override System.Drawing.Color MenuBorder { get { return System.Drawing.Color.FromArgb(66, 70, 90); } }
        public override System.Drawing.Color MenuItemBorder { get { return System.Drawing.Color.FromArgb(110, 120, 160); } }
        public override System.Drawing.Color MenuItemSelected { get { return System.Drawing.Color.FromArgb(52, 56, 76); } }
        public override System.Drawing.Color MenuItemSelectedGradientBegin { get { return System.Drawing.Color.FromArgb(52, 56, 76); } }
        public override System.Drawing.Color MenuItemSelectedGradientEnd { get { return System.Drawing.Color.FromArgb(52, 56, 76); } }
        public override System.Drawing.Color ToolStripDropDownBackground { get { return System.Drawing.Color.FromArgb(26, 28, 38); } }
        public override System.Drawing.Color ImageMarginGradientBegin { get { return System.Drawing.Color.FromArgb(26, 28, 38); } }
        public override System.Drawing.Color ImageMarginGradientMiddle { get { return System.Drawing.Color.FromArgb(26, 28, 38); } }
        public override System.Drawing.Color ImageMarginGradientEnd { get { return System.Drawing.Color.FromArgb(26, 28, 38); } }
        public override System.Drawing.Color SeparatorDark { get { return System.Drawing.Color.FromArgb(58, 62, 80); } }
        public override System.Drawing.Color SeparatorLight { get { return System.Drawing.Color.FromArgb(58, 62, 80); } }
    }

    public class PetOverlayWindow : Window
    {
        private const double BaseWidth = 330.0;
        private const double BaseHeight = 400.0;

        // Critically damped spring & inertia constants aligned with reference physics
        private const double SpringFrequency = 22.0;
        private const double InertiaDrag = 2.5;
        private const double Restitution = 0.68;
        private const double RestSpeed = 8.0;

        private readonly OverlayArgs _args;
        private readonly WebView2 _webView;
        private readonly HttpClient _http;
        private readonly JavaScriptSerializer _json;

        private IntPtr _hwnd = IntPtr.Zero;
        private double _scale = 1.0;
        private double _viewportW = BaseWidth;
        private double _viewportH = BaseHeight;
        private bool _clickThrough = false;
        private bool _alwaysOnTop = true;
        private bool _ignoringMouse = false;
        private bool _overlayVisible = true;
        private string _activeCharacter = "claude";
        private List<SessionMenuEntry> _sessions = new List<SessionMenuEntry>();

        private sealed class SessionMenuEntry
        {
            public string Id;
            public string Label;
            public bool Focused;
        }

        private List<RectF> _shapeRects = new List<RectF>();
        private List<RectF> _recoveryRects = new List<RectF>();
        private RectF _bodyBounds = new RectF { X = 40, Y = 80, Width = 250, Height = 290 };

        // Physics & drag state (in physical screen pixels)
        private bool _dragging = false;
        private bool _inMotion = false;
        private double _motionX;
        private double _motionY;
        private double _motionVx;
        private double _motionVy;
        private int _dragOriginWinX;
        private int _dragOriginWinY;
        private int _dragStartCursorX;
        private int _dragStartCursorY;
        private int _lastCursorX;
        private int _lastCursorY;
        private DateTime _lastCursorMoveAt;
        private DateTime _lastMotionTickAt;
        private DateTime _lastDragPushAt = DateTime.MinValue;

        private readonly DispatcherTimer _hitTimer;
        private readonly DispatcherTimer _motionTimer;
        private readonly DispatcherTimer _watchdogTimer;
        private bool _menuOpen = false;
        private WinForms.ContextMenuStrip _activeMenu = null;

        public PetOverlayWindow(OverlayArgs args)
        {
            _args = args;
            _scale = args.Scale;
            _clickThrough = args.ClickThrough;
            _alwaysOnTop = args.Topmost;
            _json = new JavaScriptSerializer();
            _http = new HttpClient();
            _http.Timeout = TimeSpan.FromSeconds(2);

            Title = "AI Dorm";
            WindowStyle = WindowStyle.None;
            ResizeMode = ResizeMode.NoResize;
            AllowsTransparency = false; // Required so WebView2 DirectComposition HWND renders cleanly
            Background = System.Windows.Media.Brushes.Transparent;
            ShowInTaskbar = false;
            Topmost = args.Topmost;
            Width = Math.Round(BaseWidth * _scale);
            Height = Math.Round(BaseHeight * _scale);

            _webView = new WebView2();
            _webView.DefaultBackgroundColor = System.Drawing.Color.Transparent;
            Content = _webView;

            _hitTimer = new DispatcherTimer(DispatcherPriority.Input);
            _hitTimer.Interval = TimeSpan.FromMilliseconds(12);
            _hitTimer.Tick += OnHitTestTick;

            _motionTimer = new DispatcherTimer(DispatcherPriority.Render);
            _motionTimer.Interval = TimeSpan.FromMilliseconds(16);
            _motionTimer.Tick += OnMotionTick;

            _watchdogTimer = new DispatcherTimer(DispatcherPriority.Background);
            _watchdogTimer.Interval = TimeSpan.FromMilliseconds(450);
            _watchdogTimer.Tick += OnWatchdogTick;

            Loaded += OnLoaded;
            Closed += OnClosed;
        }

        protected override void OnSourceInitialized(EventArgs e)
        {
            base.OnSourceInitialized(e);
            WindowInteropHelper helper = new WindowInteropHelper(this);
            _hwnd = helper.Handle;

            HwndSource source = HwndSource.FromHwnd(_hwnd);
            if (source != null)
            {
                source.CompositionTarget.BackgroundColor = Colors.Transparent;
                source.AddHook(WndProc);
            }

            // ToolWindow keeps us out of Alt+Tab; Layered + LWA_ALPHA=255 enables WS_EX_TRANSPARENT while preserving WebView2 DComp alpha!
            int exStyle = Native.GetWindowLong(_hwnd, Native.GWL_EXSTYLE);
            exStyle |= Native.WS_EX_TOOLWINDOW | Native.WS_EX_LAYERED;
            Native.SetWindowLong(_hwnd, Native.GWL_EXSTYLE, exStyle);
            Native.SetLayeredWindowAttributes(_hwnd, 0, 255, Native.LWA_ALPHA);

            Native.MARGINS margins = new Native.MARGINS { Left = -1, Right = -1, Top = -1, Bottom = -1 };
            Native.DwmExtendFrameIntoClientArea(_hwnd, ref margins);

            try
            {
                int noRound = Native.DWMWCP_DONOTROUND;
                Native.DwmSetWindowAttribute(_hwnd, Native.DWMWA_WINDOW_CORNER_PREFERENCE, ref noRound, Marshal.SizeOf(typeof(int)));
            }
            catch { }

            PositionInitialWindow();
            SetIgnoreMouse(true);
        }

        private IntPtr WndProc(IntPtr hwnd, int msg, IntPtr wParam, IntPtr lParam, ref bool handled)
        {
            if (msg == Native.WM_NCCALCSIZE && wParam != IntPtr.Zero)
            {
                handled = true;
                return IntPtr.Zero;
            }
            if (msg == Native.WM_ERASEBKGND)
            {
                handled = true;
                return new IntPtr(1);
            }
            if (msg == Native.WM_STYLECHANGING && (int)wParam.ToInt64() == Native.GWL_EXSTYLE)
            {
                // Prevent WPF's Window (AllowsTransparency=false) from stripping WS_EX_LAYERED,
                // which is required by Windows for WS_EX_TRANSPARENT to enable true mouse click-through.
                handled = true;
                return IntPtr.Zero;
            }
            if (msg == Native.WM_PARENTNOTIFY && _menuOpen && _activeMenu != null)
            {
                int childMsg = (int)(wParam.ToInt64() & 0xFFFF);
                if (childMsg == Native.WM_LBUTTONDOWN || childMsg == Native.WM_RBUTTONDOWN)
                {
                    DismissNativeContextMenu();
                }
            }
            return IntPtr.Zero;
        }

        private double GetDpiScale()
        {
            if (_hwnd != IntPtr.Zero)
            {
                try
                {
                    uint dpi = Native.GetDpiForWindow(_hwnd);
                    if (dpi >= 72) return dpi / 96.0;
                }
                catch { }
            }
            return 1.0;
        }

        private void PositionInitialWindow()
        {
            double dpi = GetDpiScale();
            int physW = (int)Math.Round(Width * dpi);
            int physH = (int)Math.Round(Height * dpi);

            if (_args.HasPos)
            {
                WinForms.Screen scr = WinForms.Screen.FromPoint(new System.Drawing.Point(_args.StartX + physW / 2, _args.StartY + physH / 2));
                Rectangle wa = scr.WorkingArea;
                int x = Math.Max(wa.Left - physW / 3, Math.Min(wa.Right - physW * 2 / 3, _args.StartX));
                int y = Math.Max(wa.Top - physH / 3, Math.Min(wa.Bottom - physH * 2 / 3, _args.StartY));
                MoveNative(x, y);
            }
            else
            {
                ResetPositionToBottomRight();
            }
        }

        private void ResetPositionToBottomRight()
        {
            if (_hwnd == IntPtr.Zero) return;
            double dpi = GetDpiScale();
            int physW = (int)Math.Round(Width * dpi);
            int physH = (int)Math.Round(Height * dpi);
            Rectangle wa = WinForms.Screen.PrimaryScreen.WorkingArea;
            int x = wa.Right - physW - 24;
            int y = wa.Bottom - physH - 12;
            MoveNative(x, y);
            PersistPositionAsync(x, y);
        }

        private void MoveNative(int physX, int physY)
        {
            if (_hwnd == IntPtr.Zero) return;
            Native.SetWindowPos(_hwnd, IntPtr.Zero, physX, physY, 0, 0, Native.SWP_NOSIZE | Native.SWP_NOZORDER | Native.SWP_NOACTIVATE);
        }

        private async void OnLoaded(object sender, RoutedEventArgs e)
        {
            _watchdogTimer.Start();
            _hitTimer.Start();
            await InitWebViewAsync();
        }

        private void OnClosed(object sender, EventArgs e)
        {
            _hitTimer.Stop();
            _motionTimer.Stop();
            _watchdogTimer.Stop();
            try { _http.Dispose(); } catch { }
        }

        private async Task InitWebViewAsync()
        {
            try
            {
                string userDataDir = Path.Combine(_args.DataDir, "webview2");
                Directory.CreateDirectory(userDataDir);
                CoreWebView2EnvironmentOptions envOpts = new CoreWebView2EnvironmentOptions(
                    "--disable-background-networking --disable-component-update --disable-default-apps --disable-extensions --disable-sync --no-first-run --disable-features=msSmartScreenProtection,Translate,OptimizationHints"
                );
                CoreWebView2Environment env = await CoreWebView2Environment.CreateAsync(null, userDataDir, envOpts);
                await _webView.EnsureCoreWebView2Async(env);

                _webView.DefaultBackgroundColor = System.Drawing.Color.Transparent;
                _webView.CoreWebView2.Settings.AreDefaultContextMenusEnabled = false;
                _webView.CoreWebView2.Settings.IsStatusBarEnabled = false;
                _webView.CoreWebView2.Settings.IsZoomControlEnabled = false;
                _webView.CoreWebView2.Settings.AreBrowserAcceleratorKeysEnabled = false;
                _webView.CoreWebView2.WebMessageReceived += OnWebMessageReceived;
                _webView.CoreWebView2.Navigate(_args.Url);
            }
            catch (Exception ex)
            {
                Debug.WriteLine("WebView2 init error: " + ex.Message);
            }
        }

        private void OnWatchdogTick(object sender, EventArgs e)
        {
            if (_args.ParentPid <= 0) return;
            try
            {
                Process parent = Process.GetProcessById(_args.ParentPid);
                if (parent == null || parent.HasExited)
                {
                    Application.Current.Shutdown(0);
                }
            }
            catch
            {
                Application.Current.Shutdown(0);
            }
        }

        private void SetIgnoreMouse(bool ignore)
        {
            if (_hwnd == IntPtr.Zero) return;
            int exStyle = Native.GetWindowLong(_hwnd, Native.GWL_EXSTYLE);
            bool hasTransp = (exStyle & Native.WS_EX_TRANSPARENT) != 0;
            bool hasLayered = (exStyle & Native.WS_EX_LAYERED) != 0;
            if (_ignoringMouse == ignore && hasTransp == ignore && (!ignore || hasLayered)) return;
            _ignoringMouse = ignore;

            // WS_EX_TRANSPARENT only enables click-through on top-level windows when WS_EX_LAYERED is also present.
            // WPF (AllowsTransparency=false) / WebView2 can strip WS_EX_LAYERED during window initialization, so restore it if missing.
            int nextStyle = exStyle | Native.WS_EX_TOOLWINDOW | Native.WS_EX_LAYERED;
            if (ignore) nextStyle |= Native.WS_EX_TRANSPARENT;
            else nextStyle &= ~Native.WS_EX_TRANSPARENT;

            if (nextStyle != exStyle)
            {
                Native.SetWindowLong(_hwnd, Native.GWL_EXSTYLE, nextStyle);
            }
            if (!hasLayered)
            {
                Native.SetLayeredWindowAttributes(_hwnd, 0, 255, Native.LWA_ALPHA);
                Native.MARGINS margins = new Native.MARGINS { Left = -1, Right = -1, Top = -1, Bottom = -1 };
                Native.DwmExtendFrameIntoClientArea(_hwnd, ref margins);
            }
            Native.SetWindowPos(
                _hwnd,
                IntPtr.Zero,
                0,
                0,
                0,
                0,
                Native.SWP_NOMOVE | Native.SWP_NOSIZE | Native.SWP_NOZORDER | Native.SWP_NOACTIVATE | Native.SWP_FRAMECHANGED
            );
        }

        private void OnHitTestTick(object sender, EventArgs e)
        {
            if (_hwnd == IntPtr.Zero || _dragging || _menuOpen) return;

            Native.POINT pt;
            Native.RECT wr;
            if (!Native.GetCursorPos(out pt) || !Native.GetWindowRect(_hwnd, out wr)) return;

            if (pt.X < wr.Left || pt.X > wr.Right || pt.Y < wr.Top || pt.Y > wr.Bottom)
            {
                SetIgnoreMouse(true);
                return;
            }

            double winW = Math.Max(1.0, wr.Right - wr.Left);
            double winH = Math.Max(1.0, wr.Bottom - wr.Top);
            double vw = _viewportW > 1.0 ? _viewportW : (winW / GetDpiScale());
            double vh = _viewportH > 1.0 ? _viewportH : (winH / GetDpiScale());
            double localX = (pt.X - wr.Left) * (vw / winW);
            double localY = (pt.Y - wr.Top) * (vh / winH);

            bool inRecovery = false;
            for (int i = 0; i < _recoveryRects.Count; i++)
            {
                if (_recoveryRects[i].Contains(localX, localY)) { inRecovery = true; break; }
            }

            bool inShape = false;
            if (!inRecovery && !_clickThrough && _shapeRects.Count > 0)
            {
                for (int i = 0; i < _shapeRects.Count; i++)
                {
                    if (_shapeRects[i].Contains(localX, localY)) { inShape = true; break; }
                }
            }

            bool shouldIgnore = !inRecovery && (_clickThrough || !inShape);
            SetIgnoreMouse(shouldIgnore);
        }

        private void OnWebMessageReceived(object sender, CoreWebView2WebMessageReceivedEventArgs e)
        {
            try
            {
                Dictionary<string, object> msg = _json.Deserialize<Dictionary<string, object>>(e.WebMessageAsJson);
                if (msg == null || !msg.ContainsKey("type")) return;
                string type = Convert.ToString(msg["type"]);

                if (type == "shape")
                {
                    if (msg.ContainsKey("viewportW"))
                    {
                        double vw = Convert.ToDouble(msg["viewportW"]);
                        if (vw > 10) _viewportW = vw;
                    }
                    if (msg.ContainsKey("viewportH"))
                    {
                        double vh = Convert.ToDouble(msg["viewportH"]);
                        if (vh > 10) _viewportH = vh;
                    }
                    _shapeRects = ParseRectList(msg, "rects");
                    _recoveryRects = ParseRectList(msg, "recovery");
                    RectF b;
                    if (TryParseRect(msg, "bodyBounds", out b))
                    {
                        _bodyBounds = b;
                    }
                }
                else if (type == "sync_settings")
                {
                    if (msg.ContainsKey("activeCharacter"))
                    {
                        _activeCharacter = Convert.ToString(msg["activeCharacter"]);
                    }
                    if (msg.ContainsKey("clickThrough"))
                    {
                        bool ct = Convert.ToBoolean(msg["clickThrough"]);
                        if (ct && !_clickThrough && _dragging) EndDrag(true);
                        _clickThrough = ct;
                    }
                    if (msg.ContainsKey("alwaysOnTop"))
                    {
                        _alwaysOnTop = Convert.ToBoolean(msg["alwaysOnTop"]);
                        Topmost = _alwaysOnTop;
                    }
                    if (msg.ContainsKey("scale"))
                    {
                        double nextScale = Math.Max(0.6, Math.Min(1.6, Convert.ToDouble(msg["scale"])));
                        if (Math.Abs(nextScale - _scale) > 0.01)
                        {
                            ApplyScale(nextScale);
                        }
                    }
                    if (msg.ContainsKey("sessions"))
                    {
                        List<SessionMenuEntry> nextSessions = new List<SessionMenuEntry>();
                        System.Collections.IEnumerable rawList = msg["sessions"] as System.Collections.IEnumerable;
                        if (rawList != null)
                        {
                            foreach (object obj in rawList)
                            {
                                Dictionary<string, object> dict = obj as Dictionary<string, object>;
                                if (dict == null || !dict.ContainsKey("id")) continue;
                                string sid = Convert.ToString(dict["id"]);
                                if (string.IsNullOrEmpty(sid)) continue;
                                SessionMenuEntry entry = new SessionMenuEntry();
                                entry.Id = sid;
                                entry.Label = dict.ContainsKey("label") ? Convert.ToString(dict["label"]) : sid;
                                entry.Focused = dict.ContainsKey("focused") && Convert.ToBoolean(dict["focused"]);
                                nextSessions.Add(entry);
                            }
                        }
                        _sessions = nextSessions;
                    }
                }
                else if (type == "drag_start")
                {
                    BeginDrag();
                }
                else if (type == "drag_end")
                {
                    bool cancelled = msg.ContainsKey("cancelled") && Convert.ToBoolean(msg["cancelled"]);
                    EndDrag(cancelled);
                }
                else if (type == "menu")
                {
                    ShowNativeContextMenu();
                }
                else if (type == "dismiss_menu")
                {
                    DismissNativeContextMenu();
                }
                else if (type == "set_visible")
                {
                    bool vis = !msg.ContainsKey("visible") || Convert.ToBoolean(msg["visible"]);
                    SetOverlayVisibility(vis);
                }
                else if (type == "reset_position")
                {
                    StopMotion(false);
                    ResetPositionToBottomRight();
                }
            }
            catch { }
        }

        private void ApplyScale(double nextScale)
        {
            if (_hwnd == IntPtr.Zero) return;
            StopMotion(false);
            Native.RECT wr;
            Native.GetWindowRect(_hwnd, out wr);
            double dpi = GetDpiScale();
            double newW = Math.Round(BaseWidth * nextScale);
            double newH = Math.Round(BaseHeight * nextScale);
            int nextPhysW = (int)Math.Round(newW * dpi);
            int nextPhysH = (int)Math.Round(newH * dpi);
            // Keep bottom-center anchored during scaling
            int nextX = wr.Left + ((wr.Right - wr.Left) - nextPhysW) / 2;
            int nextY = wr.Bottom - nextPhysH;

            _scale = nextScale;
            Width = newW;
            Height = newH;
            Native.SetWindowPos(_hwnd, IntPtr.Zero, nextX, nextY, nextPhysW, nextPhysH, Native.SWP_NOZORDER | Native.SWP_NOACTIVATE);
            PersistPositionAsync(nextX, nextY);
        }

        private void BeginDrag()
        {
            if (_clickThrough || _hwnd == IntPtr.Zero) return;
            StopMotion(false);
            Native.RECT wr;
            Native.POINT cur;
            if (!Native.GetWindowRect(_hwnd, out wr) || !Native.GetCursorPos(out cur)) return;

            _dragging = true;
            _inMotion = true;
            _dragOriginWinX = wr.Left;
            _dragOriginWinY = wr.Top;
            _dragStartCursorX = cur.X;
            _dragStartCursorY = cur.Y;
            _lastCursorX = cur.X;
            _lastCursorY = cur.Y;
            _motionX = wr.Left;
            _motionY = wr.Top;
            _motionVx = 0;
            _motionVy = 0;
            _lastCursorMoveAt = DateTime.UtcNow;
            _lastMotionTickAt = DateTime.UtcNow;
            SetIgnoreMouse(false);
            _motionTimer.Start();
        }

        private void EndDrag(bool cancelled)
        {
            if (!_dragging) return;
            _dragging = false;
            double idleMs = (DateTime.UtcNow - _lastCursorMoveAt).TotalMilliseconds;
            if (cancelled || idleMs > 100.0)
            {
                _motionVx = 0;
                _motionVy = 0;
            }
            else
            {
                double speed = Math.Sqrt(_motionVx * _motionVx + _motionVy * _motionVy);
                if (speed > 2200.0)
                {
                    double factor = 2200.0 / speed;
                    _motionVx *= factor;
                    _motionVy *= factor;
                }
            }
            PushDragMotion(false, _motionVx, _motionVy);
            if (_motionVx == 0 && _motionVy == 0)
            {
                StopMotion(true);
            }
        }

        private void StopMotion(bool persist)
        {
            _motionTimer.Stop();
            _dragging = false;
            _inMotion = false;
            _motionVx = 0;
            _motionVy = 0;
            if (persist && _hwnd != IntPtr.Zero)
            {
                Native.RECT wr;
                if (Native.GetWindowRect(_hwnd, out wr))
                {
                    PersistPositionAsync(wr.Left, wr.Top);
                }
            }
        }

        private void OnMotionTick(object sender, EventArgs e)
        {
            if (!_inMotion || _hwnd == IntPtr.Zero) { StopMotion(false); return; }

            DateTime now = DateTime.UtcNow;
            double dt = Math.Max(0.001, Math.Min(0.04, (now - _lastMotionTickAt).TotalSeconds));
            _lastMotionTickAt = now;

            double dpi = GetDpiScale();
            double bx = _bodyBounds.X * dpi;
            double by = _bodyBounds.Y * dpi;
            double bw = Math.Max(40.0, _bodyBounds.Width * dpi);
            double bh = Math.Max(40.0, _bodyBounds.Height * dpi);

            if (_dragging)
            {
                Native.POINT cur;
                if (!Native.GetCursorPos(out cur)) return;
                if (Math.Abs(cur.X - _lastCursorX) > 0 || Math.Abs(cur.Y - _lastCursorY) > 0)
                {
                    _lastCursorX = cur.X;
                    _lastCursorY = cur.Y;
                    _lastCursorMoveAt = now;
                }

                Rectangle wa = WinForms.Screen.FromPoint(new System.Drawing.Point(cur.X, cur.Y)).WorkingArea;
                double targetX = _dragOriginWinX + (cur.X - _dragStartCursorX);
                double targetY = _dragOriginWinY + (cur.Y - _dragStartCursorY);
                ClampToWorkArea(ref targetX, ref targetY, ref _motionVx, ref _motionVy, wa, bx, by, bw, bh, false);

                double decay = Math.Exp(-SpringFrequency * dt);
                StepSpringAxis(ref _motionX, ref _motionVx, targetX, dt, decay);
                StepSpringAxis(ref _motionY, ref _motionVy, targetY, dt, decay);

                MoveNative((int)Math.Round(_motionX), (int)Math.Round(_motionY));
                if ((now - _lastDragPushAt).TotalMilliseconds >= 30)
                {
                    _lastDragPushAt = now;
                    PushDragMotion(true, _motionVx, _motionVy);
                }
            }
            else
            {
                double decay = Math.Exp(-InertiaDrag * dt);
                double travel = (1.0 - decay) / InertiaDrag;
                _motionX += _motionVx * travel;
                _motionY += _motionVy * travel;
                _motionVx *= decay;
                _motionVy *= decay;

                int centerX = (int)Math.Round(_motionX + bx + bw / 2.0);
                int centerY = (int)Math.Round(_motionY + by + bh / 2.0);
                Rectangle wa = WinForms.Screen.FromPoint(new System.Drawing.Point(centerX, centerY)).WorkingArea;
                ClampToWorkArea(ref _motionX, ref _motionY, ref _motionVx, ref _motionVy, wa, bx, by, bw, bh, true);

                MoveNative((int)Math.Round(_motionX), (int)Math.Round(_motionY));

                double speed = Math.Sqrt(_motionVx * _motionVx + _motionVy * _motionVy);
                if (speed < RestSpeed)
                {
                    PushDragMotion(false, 0, 0);
                    StopMotion(true);
                }
            }
        }

        private static void StepSpringAxis(ref double pos, ref double vel, double dest, double dt, double decay)
        {
            double dist = pos - dest;
            double impulse = (vel + SpringFrequency * dist) * dt;
            pos = dest + (dist + impulse) * decay;
            vel = (vel - SpringFrequency * impulse) * decay;
        }

        private static void ClampToWorkArea(ref double x, ref double y, ref double vx, ref double vy, Rectangle wa, double bx, double by, double bw, double bh, bool bounce)
        {
            double minX = wa.Left - bx;
            double maxX = Math.Max(minX, wa.Right - bx - bw);
            double minY = wa.Top - by;
            double maxY = Math.Max(minY, wa.Bottom - by - bh);

            if (x < minX) { x = minX; vx = bounce ? Math.Abs(vx) * Restitution : Math.Max(0, vx); }
            if (x > maxX) { x = maxX; vx = bounce ? -Math.Abs(vx) * Restitution : Math.Min(0, vx); }
            if (y < minY) { y = minY; vy = bounce ? Math.Abs(vy) * Restitution : Math.Max(0, vy); }
            if (y > maxY) { y = maxY; vy = bounce ? -Math.Abs(vy) * Restitution : Math.Min(0, vy); }
        }

        private void PushDragMotion(bool active, double vx, double vy)
        {
            if (_webView == null || _webView.CoreWebView2 == null) return;
            try
            {
                string payload = string.Format(
                    System.Globalization.CultureInfo.InvariantCulture,
                    "{{\"type\":\"drag_motion\",\"active\":{0},\"vx\":{1:F1},\"vy\":{2:F1}}}",
                    active ? "true" : "false", vx, vy);
                _webView.CoreWebView2.PostWebMessageAsJson(payload);
            }
            catch { }
        }

        private void PushVisibilityState(bool visible)
        {
            if (_webView == null || _webView.CoreWebView2 == null) return;
            try
            {
                string payload = visible ? "{\"type\":\"visibility\",\"visible\":true}" : "{\"type\":\"visibility\",\"visible\":false}";
                _webView.CoreWebView2.PostWebMessageAsJson(payload);
            }
            catch { }
        }

        private void SetOverlayVisibility(bool visible)
        {
            if (_overlayVisible == visible) return;
            _overlayVisible = visible;
            if (visible)
            {
                Topmost = _alwaysOnTop;
                Show();
                _hitTimer.Start();
                PushVisibilityState(true);
            }
            else
            {
                DismissNativeContextMenu();
                StopMotion(false);
                _hitTimer.Stop();
                Hide();
                PushVisibilityState(false);
            }
        }

        private void PushMenuState(bool open)
        {
            if (_webView == null || _webView.CoreWebView2 == null) return;
            try
            {
                string payload = open ? "{\"type\":\"menu_state\",\"open\":true}" : "{\"type\":\"menu_state\",\"open\":false}";
                _webView.CoreWebView2.PostWebMessageAsJson(payload);
            }
            catch { }
        }

        private void DismissNativeContextMenu()
        {
            if (_activeMenu != null)
            {
                try
                {
                    _activeMenu.Close(WinForms.ToolStripDropDownCloseReason.AppClicked);
                }
                catch { }
                _activeMenu = null;
            }
            if (_menuOpen)
            {
                _menuOpen = false;
                PushMenuState(false);
            }
        }

        private void ShowNativeContextMenu()
        {
            DismissNativeContextMenu();
            _menuOpen = true;
            SetIgnoreMouse(false);
            PushMenuState(true);

            WinForms.ContextMenuStrip menu = new WinForms.ContextMenuStrip();
            _activeMenu = menu;
            menu.Renderer = new WinForms.ToolStripProfessionalRenderer(new DarkMenuColorTable());
            menu.ForeColor = System.Drawing.Color.FromArgb(242, 244, 252);
            menu.BackColor = System.Drawing.Color.FromArgb(26, 28, 38);
            menu.Font = new Font("Microsoft YaHei UI", 9.5f);

            // Switch Character Submenu
            WinForms.ToolStripMenuItem charRoot = new WinForms.ToolStripMenuItem("切换值班室友");
            charRoot.ForeColor = menu.ForeColor;
            string[,] roster = new string[,] {
                { "claude", "克小姐 (Claude)" },
                { "gemini", "极其猫 (Gemini)" },
                { "gpt", "防御龙 (ChatGPT)" },
                { "deepseek", "大肥鱼 (DeepSeek)" }
            };
            for (int i = 0; i < roster.GetLength(0); i++)
            {
                string id = roster[i, 0];
                string label = roster[i, 1];
                WinForms.ToolStripMenuItem item = new WinForms.ToolStripMenuItem(label);
                item.ForeColor = menu.ForeColor;
                item.Checked = (_activeCharacter == id);
                item.Click += delegate { PostSidecarAsync("/api/character", "{\"characterId\":\"" + id + "\"}"); };
                charRoot.DropDownItems.Add(item);
            }
            menu.Items.Add(charRoot);

            if (_sessions != null && _sessions.Count >= 2)
            {
                WinForms.ToolStripMenuItem sessRoot = new WinForms.ToolStripMenuItem("切换跟随会话");
                sessRoot.ForeColor = menu.ForeColor;
                for (int i = 0; i < _sessions.Count; i++)
                {
                    SessionMenuEntry s = _sessions[i];
                    string sid = s.Id;
                    string safeSid = sid.Replace("\\", "\\\\").Replace("\"", "\\\"");
                    WinForms.ToolStripMenuItem sItem = new WinForms.ToolStripMenuItem(s.Label);
                    sItem.ForeColor = menu.ForeColor;
                    sItem.Checked = s.Focused;
                    sItem.Click += delegate { PostSidecarAsync("/api/session/focus", "{\"sessionId\":\"" + safeSid + "\"}"); };
                    sessRoot.DropDownItems.Add(sItem);
                }
                menu.Items.Add(sessRoot);
            }

            WinForms.ToolStripMenuItem visitItem = new WinForms.ToolStripMenuItem("召唤室友来串门");
            visitItem.ForeColor = menu.ForeColor;
            visitItem.Click += delegate { PostSidecarAsync("/api/visit", "{\"action\":\"start\"}"); };
            menu.Items.Add(visitItem);

            WinForms.ToolStripMenuItem sigItem = new WinForms.ToolStripMenuItem("触发角色专属彩蛋");
            sigItem.ForeColor = menu.ForeColor;
            sigItem.Click += delegate { PostSidecarAsync("/api/interact", "{\"action\":\"signature\"}"); };
            menu.Items.Add(sigItem);

            menu.Items.Add(new WinForms.ToolStripSeparator());

            WinForms.ToolStripMenuItem ctItem = new WinForms.ToolStripMenuItem("鼠标穿透（仅保留脚边胶囊可点）");
            ctItem.ForeColor = menu.ForeColor;
            ctItem.Checked = _clickThrough;
            ctItem.Click += delegate
            {
                bool next = !_clickThrough;
                _clickThrough = next;
                PostSidecarAsync("/api/settings", "{\"clickThrough\":" + (next ? "true" : "false") + "}");
            };
            menu.Items.Add(ctItem);

            WinForms.ToolStripMenuItem scaleRoot = new WinForms.ToolStripMenuItem("桌宠缩放");
            scaleRoot.ForeColor = menu.ForeColor;
            double[] scales = new double[] { 0.75, 1.0, 1.25, 1.5 };
            for (int i = 0; i < scales.Length; i++)
            {
                double sc = scales[i];
                WinForms.ToolStripMenuItem sItem = new WinForms.ToolStripMenuItem(string.Format("{0}%", (int)(sc * 100)));
                sItem.ForeColor = menu.ForeColor;
                sItem.Checked = Math.Abs(_scale - sc) < 0.05;
                sItem.Click += delegate
                {
                    PostSidecarAsync("/api/settings", string.Format(System.Globalization.CultureInfo.InvariantCulture, "{{\"scale\":{0:F2}}}", sc));
                };
                scaleRoot.DropDownItems.Add(sItem);
            }
            menu.Items.Add(scaleRoot);

            WinForms.ToolStripMenuItem resetPosItem = new WinForms.ToolStripMenuItem("重置位置到右下角");
            resetPosItem.ForeColor = menu.ForeColor;
            resetPosItem.Click += delegate { ResetPositionToBottomRight(); };
            menu.Items.Add(resetPosItem);

            menu.Items.Add(new WinForms.ToolStripSeparator());

            WinForms.ToolStripMenuItem hideItem = new WinForms.ToolStripMenuItem("隐藏悬浮桌宠");
            hideItem.ForeColor = System.Drawing.Color.FromArgb(255, 168, 168);
            hideItem.Click += delegate
            {
                SetOverlayVisibility(false);
                PostSidecarAsync("/api/overlay", "{\"action\":\"hide\"}");
            };
            menu.Items.Add(hideItem);

            menu.Closed += delegate
            {
                if (_activeMenu == menu) _activeMenu = null;
                _menuOpen = false;
                PushMenuState(false);
            };
            if (_hwnd != IntPtr.Zero)
            {
                try { Native.SetForegroundWindow(_hwnd); } catch { }
            }
            menu.Show(WinForms.Cursor.Position);
            try { menu.Focus(); } catch { }
        }

        private void PersistPositionAsync(int x, int y)
        {
            string body = string.Format("{{\"position\":{{\"x\":{0},\"y\":{1}}}}}", x, y);
            PostSidecarAsync("/api/settings", body);
        }

        private void PostSidecarAsync(string path, string jsonBody)
        {
            Task.Run(async () =>
            {
                try
                {
                    HttpRequestMessage req = new HttpRequestMessage(HttpMethod.Post, _args.ApiBase + path);
                    if (!string.IsNullOrEmpty(_args.Token))
                    {
                        req.Headers.Add("x-aidorm-token", _args.Token);
                    }
                    req.Content = new StringContent(jsonBody, Encoding.UTF8, "application/json");
                    using (HttpResponseMessage resp = await _http.SendAsync(req)) { }
                }
                catch { }
            });
        }

        private static List<RectF> ParseRectList(Dictionary<string, object> msg, string key)
        {
            List<RectF> list = new List<RectF>();
            if (!msg.ContainsKey(key)) return list;
            object rawObj = msg[key];
            object[] arr = rawObj as object[];
            if (arr == null)
            {
                System.Collections.ArrayList al = rawObj as System.Collections.ArrayList;
                if (al != null) arr = al.ToArray();
            }
            if (arr == null) return list;

            for (int i = 0; i < arr.Length; i++)
            {
                Dictionary<string, object> item = arr[i] as Dictionary<string, object>;
                if (item == null) continue;
                RectF r;
                if (TryExtractRect(item, out r)) list.Add(r);
            }
            return list;
        }

        private static bool TryParseRect(Dictionary<string, object> msg, string key, out RectF rect)
        {
            rect = new RectF();
            if (!msg.ContainsKey(key)) return false;
            Dictionary<string, object> dict = msg[key] as Dictionary<string, object>;
            if (dict == null) return false;
            return TryExtractRect(dict, out rect);
        }

        private static bool TryExtractRect(Dictionary<string, object> d, out RectF rect)
        {
            rect = new RectF();
            try
            {
                if (!d.ContainsKey("x") || !d.ContainsKey("y") || !d.ContainsKey("width") || !d.ContainsKey("height"))
                {
                    return false;
                }
                rect.X = Convert.ToDouble(d["x"]);
                rect.Y = Convert.ToDouble(d["y"]);
                rect.Width = Convert.ToDouble(d["width"]);
                rect.Height = Convert.ToDouble(d["height"]);
                return rect.Width > 0 && rect.Height > 0;
            }
            catch
            {
                return false;
            }
        }
    }

    public static class Program
    {
        [STAThread]
        public static void Main(string[] args)
        {
            OverlayArgs cfg = OverlayArgs.Parse(args);
            Application app = new Application();
            app.ShutdownMode = ShutdownMode.OnMainWindowClose;
            PetOverlayWindow win = new PetOverlayWindow(cfg);
            app.Run(win);
        }
    }
}
