<script lang="ts">
  import Card from "../lib/components/Card.svelte";
  import MainPanel from "../lib/components/MainPanel.svelte";
  import PageLayout from "../lib/components/PageLayout.svelte";
  import TwoPanels from "../lib/components/TwoPanels.svelte";
</script>

<PageLayout title="About">
  <TwoPanels>
    {#snippet main()}
      <MainPanel title="About" detail="Drop sends files from one device to another. Both have to be online at the same time." />
    {/snippet}
    {#snippet side()}
      <Card>
        <div>
          <h2>Privacy</h2>
          <p>Files are encrypted on the device that sends them, and decrypted on the device that gets them. The server passes them on. It can't read them or their names, and it keeps no copy.</p>
          <p>The server does see the address of each device, how much is sent and when. It keeps addresses in memory for its limits, and never saves them.</p>

          <h2>Codes</h2>
          <p>A code works once, for one person. Anyone who gets it before that person can take the files, so send it somewhere private.</p>

          <h2>Trust</h2>
          <p>Nobody has audited Drop. This page comes from the same server, so you are trusting whoever runs it to serve the real one.</p>
        </div>
      </Card>
    {/snippet}
  </TwoPanels>
</PageLayout>

<style>
  div {
    display: grid;
    align-content: start;
    gap: var(--space-small);
    overflow-y: auto;
  }

  h2 {
    font-size: var(--text-large);
    line-height: 1.3;
    letter-spacing: -0.01em;

    &:not(:first-child) {
      margin-block-start: var(--space-medium);
    }
  }
</style>
