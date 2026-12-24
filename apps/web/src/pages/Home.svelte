<script lang="ts">
  import { getWhoAmI } from "../lib/api";
  import PageLayout from "../lib/components/PageLayout.svelte";
  import ReceivePanel from "../lib/components/ReceivePanel.svelte";
  import SendPanel from "../lib/components/SendPanel.svelte";

  const whoAmI = getWhoAmI();
</script>

<PageLayout title="Drop">
  <p>Send files to any device with a short code.</p>
  {#if isSecureContext}
    <ReceivePanel />
    {#await whoAmI then { role }}
      {#if role === "nobody"}
        <p><a href="/sign-in">Sign in</a> to send.</p>
      {:else}
        <SendPanel />
      {/if}
    {/await}
  {:else}
    <!-- Browsers only allow encryption on a secure address. -->
    <p>Drop needs a secure address. Open it with https.</p>
  {/if}
</PageLayout>
