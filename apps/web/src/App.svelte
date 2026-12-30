<script lang="ts">
  import type { Component } from "svelte";
  import Home from "./pages/Home.svelte";
  import Invite from "./pages/Invite.svelte";
  import NotFound from "./pages/NotFound.svelte";
  import Settings, { SETTINGS_SECTIONS } from "./pages/Settings.svelte";
  import SignIn from "./pages/SignIn.svelte";

  /** Every link is a plain page load. No page needs anything from another, so there is no router. */
  const PAGES: Record<string, Component> = {
    "/": Home,
    "/invite": Invite,
    "/share": Home,
    ...Object.fromEntries(SETTINGS_SECTIONS.map(({ address }) => [address, Settings])),
    "/sign-in": SignIn,
  };

  const Page = PAGES[location.pathname] ?? NotFound;
</script>

<Page />
