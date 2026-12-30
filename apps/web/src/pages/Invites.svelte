<script lang="ts">
  import type { InviteSummary } from "@drop/protocol/client";
  import { listInvites, revokeInvite } from "../lib/api";
  import Button from "../lib/components/Button.svelte";
  import Card from "../lib/components/Card.svelte";
  import CopyButton from "../lib/components/CopyButton.svelte";
  import InviteForm from "../lib/components/InviteForm.svelte";
  import InviteRow from "../lib/components/InviteRow.svelte";
  import MainPanel from "../lib/components/MainPanel.svelte";
  import PageLayout from "../lib/components/PageLayout.svelte";
  import TwoPanels from "../lib/components/TwoPanels.svelte";
  import { whoAmIAtLoad } from "../lib/whoAmI";

  let isOwner = $state<boolean | null>(null);
  let invites = $state.raw<InviteSummary[] | null>(null);
  let hasFailed = $state(false);
  let newLink = $state<string | null>(null);

  async function refresh(): Promise<void> {
    const result = await listInvites();
    hasFailed = !result.ok;
    invites = result.ok ? result.data : null;
  }

  async function showNewInvite(link: string): Promise<void> {
    newLink = link;
    await refresh();
  }

  async function revoke(id: string): Promise<void> {
    await revokeInvite(id);
    await refresh();
  }

  void whoAmIAtLoad.then(async ({ role }) => {
    isOwner = role === "owner";
    if (isOwner) await refresh();
  });
</script>

<PageLayout title="Invites">
  {#if isOwner === false}
    <MainPanel title="Invites"><p><a href="/sign-in">Sign in</a> to manage invites.</p></MainPanel>
  {:else if hasFailed}
    <MainPanel title="Invites" isStopped><p role="alert">The invites can't be loaded. Reload the page.</p></MainPanel>
  {:else if invites}
    <TwoPanels>
      {#snippet main()}
        {#if newLink}
          <MainPanel title="Invites">
            <section aria-label="New link">
              <p class="link">{newLink}</p>
              <p>This link is shown only once.</p>
              <div>
                <CopyButton text={newLink} label="Copy link" />
                <Button variant="secondary" onclick={() => (newLink = null)}>New invite</Button>
              </div>
            </section>
          </MainPanel>
        {:else}
          <MainPanel title="Invites" markPlace="none"><InviteForm oncreate={showNewInvite} /></MainPanel>
        {/if}
      {/snippet}
      {#snippet side()}
        <Card>
          {#if invites?.length}
            <ul>
              {#each invites as invite (invite.id)}
                <InviteRow {invite} onrevoke={() => revoke(invite.id)} />
              {/each}
            </ul>
          {:else}
            <p>No invites yet.</p>
          {/if}
        </Card>
      {/snippet}
    </TwoPanels>
  {:else}
    <MainPanel title="Invites" />
  {/if}
</PageLayout>

<style>
  section {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: var(--space-small);
  }

  section > div {
    display: flex;
    gap: var(--space-small);
    margin-block-start: auto;
  }

  p {
    margin-block-start: 0.625rem;
  }

  .link {
    max-inline-size: 22em;
    font-size: var(--text-large);
    font-weight: 500;
    overflow-wrap: anywhere;
  }

  ul {
    display: grid;
    align-content: start;
    gap: var(--space-medium);
    margin: 0;
    padding: 0;
    overflow-y: auto;
    list-style: none;
  }
</style>
