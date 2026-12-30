<script lang="ts">
  import type { InviteState, InviteSummary } from "@drop/protocol/client";
  import { tick } from "svelte";
  import Button from "./Button.svelte";
  import Confirmation from "./Confirmation.svelte";

  interface Props {
    invite: InviteSummary;
    onrevoke: () => void;
  }

  const { invite, onrevoke }: Props = $props();

  const ENDED: Partial<Record<InviteState, string>> = { expired: "Expired", revoked: "Revoked" };

  const canRevoke = $derived(invite.state === "active" || invite.state === "usedUp");
  const endDate = $derived(new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(invite.expiresAt));

  let row = $state<HTMLElement>();
  let isAsking = $state(false);

  function confirmRevoke(): void {
    isAsking = false;
    onrevoke();
  }

  async function cancel(): Promise<void> {
    isAsking = false;
    await tick();
    row?.querySelector("button")?.focus();
  }
</script>

<li bind:this={row} class={{ isAsking }}>
  {#if isAsking}
    <Confirmation question="Revoke the invite for {invite.label}? A transfer that is running will stop." action="Revoke" onconfirm={confirmRevoke} oncancel={cancel} />
  {:else}
    <span class="label">{invite.label}</span>
    <span class="details">{invite.usedSends} of {invite.maxSends} sends used, until <span class="date">{endDate}</span></span>
    {#if ENDED[invite.state]}
      <strong>{ENDED[invite.state]}</strong>
    {/if}
    {#if canRevoke}
      <span class="action"><Button variant="secondary" onclick={() => (isAsking = true)} aria-label="Revoke the invite for {invite.label}">Revoke</Button></span>
    {/if}
  {/if}
</li>

<style>
  li {
    display: grid;
    grid-template-columns: 1fr auto;
    align-items: center;
    column-gap: var(--space-medium);
    min-block-size: var(--control-height);
  }

  .date {
    white-space: nowrap;
  }

  .isAsking {
    display: flex;
  }

  .label {
    font-weight: 500;
    overflow-wrap: anywhere;
  }

  .details {
    grid-column: 1;
    color: var(--colour-text-quiet);
  }

  strong {
    color: var(--colour-text-quiet);
    font-weight: 500;
  }

  strong,
  .action {
    grid-column: 2;
    grid-row: 1 / span 2;
  }
</style>
