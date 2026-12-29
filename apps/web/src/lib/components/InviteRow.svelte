<script lang="ts">
  import type { InviteState, InviteSummary } from "@drop/protocol/client";
  import Button from "./Button.svelte";

  interface Props {
    invite: InviteSummary;
    onrevoke: () => void;
  }

  const { invite, onrevoke }: Props = $props();

  const ENDED: Partial<Record<InviteState, string>> = { usedUp: "Used up", expired: "Expired", revoked: "Revoked" };

  const canRevoke = $derived(invite.state === "active" || invite.state === "usedUp");
  const endDate = $derived(new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(invite.expiresAt));

  function confirmRevoke(): void {
    if (confirm(`Revoke the invite for ${invite.label}? A transfer that is running will stop.`)) onrevoke();
  }
</script>

<li>
  <span class="label">{invite.label}</span>
  <span class="details">{invite.usedSends} of {invite.maxSends} sends used, until {endDate}</span>
  {#if ENDED[invite.state]}
    <strong>{ENDED[invite.state]}</strong>
  {/if}
  {#if canRevoke}
    <span class="action"><Button variant="secondary" onclick={confirmRevoke} aria-label="Revoke the invite for {invite.label}">Revoke</Button></span>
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

  .label {
    font-weight: 500;
    overflow-wrap: anywhere;
  }

  .details {
    grid-column: 1;
    color: var(--colour-text-quiet);
  }

  strong,
  .action {
    grid-column: 2;
    grid-row: 1 / span 2;
  }
</style>
