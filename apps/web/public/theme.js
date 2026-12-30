/** Shows a theme that someone picked, whatever the device uses. */
window.showTheme = theme => {
  document.documentElement.dataset.theme = theme;
  for (const meta of document.querySelectorAll('meta[name="theme-color"]')) {
    meta.media = meta.dataset.themeOf === theme ? "all" : "not all";
  }
};

// Runs before the page is drawn, so that a saved theme never shows the other one first.
try {
  const theme = localStorage.getItem("theme");
  if (theme === "light" || theme === "dark") window.showTheme(theme);
} catch {
  // The browser blocks storage, so the page follows the device.
}
