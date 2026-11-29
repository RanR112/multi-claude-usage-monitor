(function () {
    var KEY = "claudeMonitorTheme"; // "auto" | "light" | "dark"
    var ORDER = ["auto", "light", "dark"];
    var LABEL = { auto: "Auto", light: "Light", dark: "Dark" };
    var root = document.documentElement;

    function read() {
        try {
            var v = localStorage.getItem(KEY);
            return ORDER.indexOf(v) === -1 ? "auto" : v;
        } catch (e) {
            return "auto";
        }
    }

    function apply(pref) {
        root.setAttribute("data-theme-pref", pref);
        if (pref === "auto") root.removeAttribute("data-theme");
        else root.setAttribute("data-theme", pref);
    }

    function updateButton(btn, pref) {
        var text = "Theme: " + LABEL[pref];
        btn.title = text;
        btn.setAttribute("aria-label", text);
    }

    // Terapkan segera, sebelum body dirender
    apply(read());

    document.addEventListener("DOMContentLoaded", function () {
        var btn = document.getElementById("themeBtn");
        if (!btn) return;
        updateButton(btn, read());
        btn.addEventListener("click", function () {
            var next = ORDER[(ORDER.indexOf(read()) + 1) % ORDER.length];
            try {
                localStorage.setItem(KEY, next);
            } catch (e) {}
            apply(next);
            updateButton(btn, next);
        });
    });

    // Sinkron antar halaman (popup, settings, welcome) saat pilihan berubah
    window.addEventListener("storage", function (e) {
        if (e.key === KEY) apply(read());
    });
})();
