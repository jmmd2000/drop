<script lang="ts">
  import { formatBytes, type InviteState, type WhoAmI } from "@drop/protocol/client";
  import { getWhoAmI } from "../lib/api";
  import PageLayout from "../lib/components/PageLayout.svelte";
  import ReceivePanel from "../lib/components/ReceivePanel.svelte";
  import SendPanel from "../lib/components/SendPanel.svelte";
  import { whoAmIAtLoad } from "../lib/whoAmI";

  type GuestInvite = Extract<WhoAmI, { role: "guest" }>["invite"];

  const BLOCKED_REASONS: Partial<Record<InviteState, string>> = {
    expired: "Your invite has run out.",
    revoked: "Your invite has been ended.",
    usedUp: "Your invite has no sends left.",
  };

  function describeInvite({ sendsLeft, maxBytesPerSend }: GuestInvite): string {
    return `${sendsLeft} ${sendsLeft === 1 ? "send" : "sends"} left, up to ${formatBytes(maxBytesPerSend)} each.`;
  }

  let whoAmI = $state.raw<WhoAmI | null>(null);

  async function refresh(): Promise<void> {
    whoAmI = await getWhoAmI();
  }

  void whoAmIAtLoad.then(answer => (whoAmI = answer));
</script>

<PageLayout title="Drop">
  <p>Send files to any device with a short code.</p>
  {#if isSecureContext}
    <ReceivePanel />
    {#if whoAmI?.role === "nobody"}
      <p>You need an invite to send. If this is your server, <a href="/sign-in">sign in</a>.</p>
    {:else if whoAmI?.role === "guest"}
      <SendPanel maxBytes={whoAmI.invite.maxBytesPerSend} blockedReason={BLOCKED_REASONS[whoAmI.invite.state]} onend={refresh} />
      {#if whoAmI.invite.state === "active"}
        <p>{describeInvite(whoAmI.invite)}</p>
      {/if}
    {:else if whoAmI}
      <SendPanel />
    {/if}
  {:else}
    <!-- Browsers only allow encryption on a secure address. -->
    <p>Drop needs a secure address. Open it with https.</p>
  {/if}
</PageLayout>
