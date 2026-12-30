<script module lang="ts">
  import AccessSection from "../lib/components/AccessSection.svelte";
  import StatsSection from "../lib/components/StatsSection.svelte";
  import TransfersSection from "../lib/components/TransfersSection.svelte";

  /** Each section has an address of its own. */
  export const SETTINGS_SECTIONS = [
    { address: "/settings", name: "Access", Section: AccessSection },
    { address: "/settings/transfers", name: "Transfers", Section: TransfersSection },
    { address: "/settings/stats", name: "Stats", Section: StatsSection },
  ];
</script>

<script lang="ts">
  import Card from "../lib/components/Card.svelte";
  import MainPanel from "../lib/components/MainPanel.svelte";
  import PageLayout from "../lib/components/PageLayout.svelte";
  import SettingsPanel from "../lib/components/SettingsPanel.svelte";
  import { getBuild } from "../lib/api";
  import { transferControls } from "../lib/transferControls.svelte";
  import { whoAmIAtLoad } from "../lib/whoAmI";

  const current = SETTINGS_SECTIONS.find(({ address }) => address === location.pathname);

  const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });

  /** What the server runs, such as "Drop 1.2.0, 30 Dec 2026". */
  async function describeBuild(): Promise<string> {
    const result = await getBuild();
    if (!result.ok) return "";
    const { version, builtAt } = result.data;
    return builtAt === "" ? `Drop ${version}` : `Drop ${version}, ${dateFormat.format(new Date(builtAt))}`;
  }

  let isOwner = $state<boolean | null>(null);
  let build = $state("");
  void whoAmIAtLoad.then(({ role }) => {
    isOwner = role === "owner";
    if (isOwner) void transferControls.refresh();
  });
  void describeBuild().then(description => (build = description));
</script>

<PageLayout title="Settings">
  {#if isOwner === false}
    <MainPanel title="Settings"><p class="signIn"><a href="/sign-in">Sign in</a> to change the settings.</p></MainPanel>
  {:else}
    <div>
      <SettingsPanel sections={SETTINGS_SECTIONS} {build} status={transferControls.status} />
      <Card>
        <div class="section">
          {#if isOwner && current}<current.Section />{/if}
        </div>
      </Card>
      {#if current?.address === "/settings"}<p>{build}</p>{/if}
    </div>
  {/if}
</PageLayout>

<style>
  div:not(.section) {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 0.75rem;
    min-block-size: 0;

    @media (width >= 56rem) {
      display: grid;
      grid-template-columns: 19rem minmax(0, 1fr);
      grid-template-rows: minmax(0, 1fr);
      gap: var(--space-medium);
    }
  }

  /* The padding leaves room for focus rings, which would be cut off at the edge of what scrolls. */
  .section {
    display: flex;
    flex: 1;
    flex-direction: column;
    margin: -0.375rem;
    padding: 0.375rem;
    overflow-y: auto;
  }

  p {
    padding-inline: 0.625rem;
    color: var(--colour-text-quiet);
    font-size: 0.9375rem;

    /* The panel has it at this width. */
    @media (width >= 56rem) {
      display: none;
    }
  }

  .signIn {
    display: block;
    margin-block-start: 0.625rem;
    padding: 0;
    font-size: inherit;
  }
</style>
