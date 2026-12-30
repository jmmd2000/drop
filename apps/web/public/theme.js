// Runs before the page is drawn, so that a saved theme never shows the other one first.
try {
  const theme = localStorage.getItem("theme");
  if (theme === "light" || theme === "dark") document.documentElement.dataset.theme = theme;
} catch {
  // The browser blocks storage, so the page follows the device.
}
