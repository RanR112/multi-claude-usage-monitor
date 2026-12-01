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

    function resolve(pref) {
        if (pref !== "auto") return pref;
        try {
            return window.matchMedia("(prefers-color-scheme: dark)").matches
                ? "dark"
                : "light";
        } catch (e) {
            return "light";
        }
    }

    function apply(pref) {
        root.setAttribute("data-theme-pref", pref);
        // Resolve Auto here so the CSS always has one concrete palette. This
        // keeps manual Light correct even when the OS is dark, and manual Dark
        // correct even when the OS is light.
        root.setAttribute("data-theme", resolve(pref));
    }

    function updateButton(btn, pref) {
        var text = "Theme: " + LABEL[pref];
        btn.title = text;
        btn.setAttribute("aria-label", text);
    }

    // Terapkan segera, sebelum body dirender
    apply(read());

    // Ikuti perubahan tema sistem selama pilihan Auto aktif.
    try {
        var media = window.matchMedia("(prefers-color-scheme: dark)");
        var onSystemTheme = function () {
            if (read() === "auto") apply("auto");
        };
        if (media.addEventListener) media.addEventListener("change", onSystemTheme);
        else if (media.addListener) media.addListener(onSystemTheme);
    } catch (e) {}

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
        if (e.key !== KEY) return;
        var pref = read();
        apply(pref);
        var btn = document.getElementById("themeBtn");
        if (btn) updateButton(btn, pref);
    });
})();
