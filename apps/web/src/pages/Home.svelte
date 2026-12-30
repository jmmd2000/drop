<script lang="ts">
  import { formatBytes, type InviteState, type WhoAmI } from "@drop/protocol/client";
  import { getWhoAmI, setTransfersPaused } from "../lib/api";
  import Button from "../lib/components/Button.svelte";
  import Card from "../lib/components/Card.svelte";
  import MainPanel from "../lib/components/MainPanel.svelte";
  import PageLayout from "../lib/components/PageLayout.svelte";
  import ReceivePanel from "../lib/components/ReceivePanel.svelte";
  import SendPanel from "../lib/components/SendPanel.svelte";
  import { shareAtLoad } from "../lib/openedShare";
  import { checkPickedFiles, type PickedItem } from "../lib/transfer/pickedFiles";
  import { progressShare } from "../lib/transfer/progressShare";
  import type { ReceiveTransfer } from "../lib/transfer/receiveTransfer.svelte";
  import type { SendJob } from "../lib/transfer/sendJob.svelte";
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
  let send = $state.raw<SendJob | null>(null);
  let receive = $state.raw<ReceiveTransfer | null>(null);
  let showsKeptFiles = $state(false);
  /** The code of someone who asked for files, while this page sends to them. */
  let requestCode = $state<string | null>(null);

  /** Shows how a transfer is going to someone who is in another tab. */
  const title = $derived.by(() => {
    const stage = send?.stage ?? receive?.stage;
    if (stage?.name === "sending" || stage?.name === "receiving") return `${Math.floor(progressShare(stage.progress) * 100)}%`;
    if (stage?.name === "offered" && receive) return "Accept?";
    if (stage?.name === "finished") return send ? "Sent" : "Received";
    return undefined;
  });

  const isPaused = $derived(whoAmI?.role === "owner" && whoAmI.isPaused);
  let hasResumeFailed = $state(false);

  async function resume(): Promise<void> {
    const result = await setTransfersPaused(false);
    hasResumeFailed = !result.ok;
    if (result.ok) await refresh();
  }

  async function refresh(): Promise<void> {
    whoAmI = await getWhoAmI();
  }

  /** A link that opens on a finished send takes its place. */
  const isSendOnPage = $derived(send ? send.stage.name !== "finished" : requestCode !== null);

  /** A code that waits for the person to say if a broken send goes there. */
  let linkedCode = $state<string | null>(null);

  /** A link that opens on a broken send sends what is missing. Files that were for a code from this page can be for someone else, so that asks first. */
  function openLinkDuringSend(code: string): boolean {
    if (send?.stage.name !== "failed" || send.missing.length + send.arrived.length === 0) return false;
    if (send.requestCode === undefined) linkedCode = code;
    else send.sendRest(code);
    return true;
  }

  function closeSend(): void {
    send = null;
    requestCode = null;
  }

  /** The owner has a code beside the send panel, and anyone who can send has their received files there. */
  const isTwoColumns = $derived((whoAmI?.role === "owner" && !isPaused) || (whoAmI?.role !== "nobody" && showsKeptFiles));

  /** What another app shared, until it's sent or cancelled. */
  let sharedItems = $state.raw<PickedItem[] | null>(null);
  let shareProblem = $state<string | null>(null);

  /** Why this person can't send anything now, or null when they can. */
  function whyBlocked(person: WhoAmI): string | null {
    if (person.role === "nobody") return "You need an invite to send. If this is your server, sign in and share them again.";
    if (person.role === "guest") return BLOCKED_REASONS[person.invite.state] ?? null;
    return person.isPaused ? "New transfers are paused." : null;
  }

  async function openShare(person: WhoAmI): Promise<void> {
    const share = await shareAtLoad;
    if (!share) return;
    if (!share.ok) {
      shareProblem = share.problem;
      return;
    }
    shareProblem = whyBlocked(person);
    if (shareProblem) return;
    const checked = checkPickedFiles(share.files, person.role === "guest" ? person.invite.maxBytesPerSend : Infinity);
    if (checked.ok) sharedItems = checked.items;
    else shareProblem = checked.problem;
  }

  void whoAmIAtLoad.then(async answer => {
    await openShare(answer);
    whoAmI = answer;
  });
</script>

<PageLayout {title} fitsPhone={!showsKeptFiles}>
  <h1 class="visually-hidden">Drop</h1>
  {#if !isSecureContext}
    <!-- Browsers only allow encryption on a secure address. -->
    <MainPanel headingLevel={2} title="Drop needs a secure address" detail="Open it with https." isStopped />
  {:else if shareProblem}
    <MainPanel headingLevel={2} title="These files can't be sent" detail={shareProblem} isStopped>
      <span class="action"><Button onclick={() => (shareProblem = null)}>Close</Button></span>
    </MainPanel>
  {:else}
    <div class={{ isTwoColumns: isTwoColumns && !sharedItems && !send && !receive && !requestCode }}>
      {#if requestCode}
        <div><SendPanel bind:job={send} {requestCode} onrequestend={() => (requestCode = null)} /></div>
      {:else if whoAmI?.role === "guest"}
        <div hidden={receive !== null}>
          <SendPanel
            bind:job={send}
            bind:linkedCode
            readyItems={sharedItems}
            onreadyend={() => (sharedItems = null)}
            detail={describeInvite(whoAmI.invite)}
            maxBytes={whoAmI.invite.maxBytesPerSend}
            blockedReason={BLOCKED_REASONS[whoAmI.invite.state]}
            ignoresDrops={receive !== null}
            onend={refresh}
          />
        </div>
      {:else if isPaused && !send}
        <div hidden={receive !== null}>
          <MainPanel headingLevel={2} title="New transfers are paused" detail={hasResumeFailed ? "They can't be resumed right now. Try again." : undefined} isStopped>
            <span class="action"><Button onclick={resume}>Resume</Button></span>
          </MainPanel>
        </div>
      {:else if whoAmI?.role === "owner"}
        <div hidden={receive !== null}>
          <SendPanel
            bind:job={send}
            bind:linkedCode
            readyItems={sharedItems}
            onreadyend={() => (sharedItems = null)}
            detail={canDrop ? "Drop files or a folder anywhere on the page" : undefined}
            ignoresDrops={receive !== null}
          />
        </div>
      {/if}

      <div class={{ isSmall: !receive && whoAmI?.role !== "nobody" }} hidden={whoAmI === null || send !== null || sharedItems !== null || requestCode !== null}>
        <ReceivePanel
          bind:transfer={receive}
          bind:showsKeptFiles
          isSending={isSendOnPage}
          onlinkduringsend={openLinkDuringSend}
          onlink={closeSend}
          isMain={whoAmI?.role === "nobody"}
          canAsk={whoAmI?.role === "owner" && !isPaused && !sharedItems}
          onrequestcode={code => (requestCode = code)}
        />
      </div>

      {#if whoAmI?.role === "nobody" && !receive && !requestCode}
        <Card isStrip>
          <h2>Send</h2>
          <p>You need an invite to send. If this is your server, <a href="/sign-in">sign in</a>.</p>
        </Card>
      {/if}
    </div>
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

  div:has(> div) {
    gap: 0.75rem;

    @media (width >= 56rem) {
      gap: var(--space-medium);
    }
  }

  /* The second column is for receiving. */
  .isTwoColumns {
    @media (width >= 56rem) {
      display: grid;
      grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr);
      grid-template-rows: minmax(0, 1fr);
    }

    @media (width >= 70rem) {
      grid-template-columns: minmax(0, 1.55fr) minmax(0, 1fr);
    }
  }

  .action {
    margin-block-start: auto;
  }

  p {
    color: var(--colour-text-quiet);
  }
</style>
