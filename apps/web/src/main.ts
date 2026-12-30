import "@fontsource-variable/hanken-grotesk";
import { mount } from "svelte";
import App from "./App.svelte";
import "./app.css";

// It only takes files that other apps share, so the site works the same in a browser that refuses it.
if (import.meta.env.PROD) void navigator.serviceWorker?.register("/serviceWorker.js", { type: "module" }).catch(() => undefined);

mount(App, { target: document.body });
