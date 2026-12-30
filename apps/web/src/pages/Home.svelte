<script lang="ts">
  import { formatBytes, type InviteState, type WhoAmI } from "@drop/protocol/client";
  import { getWhoAmI } from "../lib/api";
  import Card from "../lib/components/Card.svelte";
  import MainPanel from "../lib/components/MainPanel.svelte";
  import PageLayout from "../lib/components/PageLayout.svelte";
  import ReceivePanel from "../lib/components/ReceivePanel.svelte";
  import SendPanel from "../lib/components/SendPanel.svelte";
  import { progressShare } from "../lib/transfer/progressShare";
  import type { ReceiveTransfer } from "../lib/transfer/receiveTransfer.svelte";
  import type { SendTransfer } from "../lib/transfer/sendTransfer.svelte";
  import { whoAmIAtLoad } from "../lib/whoAmI";

  type GuestInvite = Extract<WhoAmI, { role: "guest" }>["invite"];

  const BLOCKED_REASONS: Partial<Record<InviteState, string>> = {
    expired: "Your invite has run out.",
    revoked: "Your invite has been ended.",
    usedUp: "Your invite has no sends left.",
  };

  function describeInvite({ sendsLeft, maxBytesPerSend }: GuestInvite): string {
    return `${sendsLeft} ${sendsLeft === 1 ? "send" : "sends"} left, up to ${formatBytes(maxBytesPerSend)} each`;
  }

  const canDrop = !matchMedia("(pointer: coarse)").matches;

  let whoAmI = $state.raw<WhoAmI | null>(null);
  let send = $state.raw<SendTransfer | null>(null);
  let receive = $state.raw<ReceiveTransfer | null>(null);
  /** Shows how a transfer is going to someone who is in another tab. */
  const title = $derived.by(() => {
    const stage = send?.stage ?? receive?.stage;
    if (stage?.name === "sending" || stage?.name === "receiving") return `${Math.floor(progressShare(stage.progress) * 100)}%`;
    if (stage?.name === "finished") return send ? "Sent" : "Received";
    return undefined;
  });

  async function refresh(): Promise<void> {
    whoAmI = await getWhoAmI();
  }

  void whoAmIAtLoad.then(answer => (whoAmI = answer));
</script>

<PageLayout {title}>
  <h1 class="visually-hidden">Drop</h1>
  {#if !isSecureContext}
    <!-- Browsers only allow encryption on a secure address. -->
    <MainPanel headingLevel={2} title="Drop needs a secure address" detail="Open it with https." isStopped />
  {:else}
    {#if whoAmI?.role === "guest"}
      <div hidden={receive !== null}>
        <SendPanel
          bind:transfer={send}
          detail={describeInvite(whoAmI.invite)}
          maxBytes={whoAmI.invite.maxBytesPerSend}
          blockedReason={BLOCKED_REASONS[whoAmI.invite.state]}
          ignoresDrops={receive !== null}
          onend={refresh}
        />
      </div>
    {:else if whoAmI?.role === "owner"}
      <div hidden={receive !== null}>
        <SendPanel bind:transfer={send} detail={canDrop ? "Drop files or a folder anywhere on the page" : undefined} ignoresDrops={receive !== null} />
      </div>
    {/if}

    <div class={{ isSmall: !receive && whoAmI?.role !== "nobody" }} hidden={whoAmI === null || send !== null}>
      <ReceivePanel bind:transfer={receive} isSending={send !== null} isMain={whoAmI?.role === "nobody"} />
    </div>

    {#if whoAmI?.role === "nobody" && !receive}
      <Card isStrip>
        <h2>Send</h2>
        <p>You need an invite to send. If this is your server, <a href="/sign-in">sign in</a>.</p>
      </Card>
    {/if}
  {/if}
</PageLayout>

<style>
  div {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-block-size: 0;
  }

  .isSmall {
    flex: none;
  }

  p {
    color: var(--colour-text-quiet);
  }
</style>
