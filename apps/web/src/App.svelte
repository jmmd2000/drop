<script lang="ts">
  import type { Component } from "svelte";
  import About from "./pages/About.svelte";
  import Home from "./pages/Home.svelte";
  import Invite from "./pages/Invite.svelte";
  import Invites from "./pages/Invites.svelte";
  import NotFound from "./pages/NotFound.svelte";
  import SignIn from "./pages/SignIn.svelte";

  /** Every link is a plain page load. No page needs anything from another, so there is no router. */
  const PAGES: Record<string, Component> = {
    "/": Home,
    "/about": About,
    "/invite": Invite,
    "/invites": Invites,
    "/sign-in": SignIn,
  };

  const Page = PAGES[location.pathname] ?? NotFound;
</script>

<Page />
