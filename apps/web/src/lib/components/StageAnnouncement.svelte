<script lang="ts">
  interface Props {
    /** The stage's title, or nothing before a transfer. */
    title?: string;
    detail?: string;
  }

  const { title, detail }: Props = $props();

  const text = $derived([title, detail].filter(Boolean).join(", "));
</script>

<!-- This stays on the page between transfers, because a screen reader only reads changes to a line it already knows. -->
<p class="visually-hidden" role="status">{text}</p>
