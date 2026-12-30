<script lang="ts">
  import MainPanel from "../lib/components/MainPanel.svelte";
  import PageLayout from "../lib/components/PageLayout.svelte";
</script>

<PageLayout title="Page not found">
  <MainPanel title="Page not found" isStopped>
    <p><a href="/">Home</a></p>
  </MainPanel>
</PageLayout>

<style>
  p {
    margin-block-start: auto;
  }
</style>
