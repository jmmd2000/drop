<script lang="ts">
  import { formatBytes, type InviteState, type WhoAmI } from "@drop/protocol/client";
  import { getWhoAmI } from "../lib/api";
  import PageLayout from "../lib/components/PageLayout.svelte";
  import ReceivePanel from "../lib/components/ReceivePanel.svelte";
  import SendPanel from "../lib/components/SendPanel.svelte";
  import TaskSwitch, { type Task } from "../lib/components/TaskSwitch.svelte";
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
    return `${sendsLeft} ${sendsLeft === 1 ? "send" : "sends"} left, up to ${formatBytes(maxBytesPerSend)} each.`;
  }

  let whoAmI = $state.raw<WhoAmI | null>(null);
  let send = $state.raw<SendTransfer | null>(null);
  let receive = $state.raw<ReceiveTransfer | null>(null);
  /** A link to this page has a code after the #. */
  let task = $state<Task>(location.hash.length > 1 ? "receive" : "send");

  const isStarting = $derived(!send && !receive);
  const canSend = $derived(whoAmI !== null && whoAmI.role !== "nobody");
  const shownTask = $derived(canSend ? task : "receive");

  const markFilled = $derived.by(() => {
    const stage = send?.stage ?? receive?.stage;
    return stage?.name === "sending" || stage?.name === "receiving" ? progressShare(stage.progress) : 1;
  });

  /** Files can be dropped while the page shows Receive. */
  $effect(() => {
    if (send) task = "send";
  });

  function showReceive(): void {
    if (!send) task = "receive";
  }

  async function refresh(): Promise<void> {
    whoAmI = await getWhoAmI();
  }

  void whoAmIAtLoad.then(answer => (whoAmI = answer));
</script>

<PageLayout title="Drop" isTitleHidden {markFilled}>
  {#if isSecureContext}
    {#if canSend && isStarting}
      <TaskSwitch bind:task />
    {/if}

    <div class={{ isRunning: receive }} hidden={whoAmI === null || shownTask !== "receive"}>
      <ReceivePanel bind:transfer={receive} onlink={showReceive} />
    </div>

    <div class={{ isRunning: send }} hidden={shownTask !== "send"}>
      {#if whoAmI?.role === "guest"}
        <SendPanel bind:transfer={send} maxBytes={whoAmI.invite.maxBytesPerSend} blockedReason={BLOCKED_REASONS[whoAmI.invite.state]} ignoresDrops={receive !== null} onend={refresh} />
        {#if isStarting && whoAmI.invite.state === "active"}
          <p class="note">{describeInvite(whoAmI.invite)}</p>
        {/if}
      {:else if whoAmI?.role === "owner"}
        <SendPanel bind:transfer={send} ignoresDrops={receive !== null} />
      {/if}
    </div>

    {#if whoAmI?.role === "nobody" && isStarting}
      <p class="note">You need an invite to send. If this is your server, <a href="/sign-in">sign in</a>.</p>
    {/if}
  {:else}
    <!-- Browsers only allow encryption on a secure address. -->
    <p>Drop needs a secure address. Open it with https.</p>
  {/if}
</PageLayout>

<style>
  div {
    display: flex;
    flex-direction: column;
    gap: var(--space-medium);
  }

  /* The actions of a transfer sit at the foot of a phone's screen. */
  .isRunning {
    flex: 1;
  }

  .note {
    color: var(--colour-text-quiet);
  }
</style>
