<script lang="ts">
  interface Props {
    /** In milliseconds since 1970. */
    endsAt: number;
  }

  const { endsAt }: Props = $props();

  let now = $state(Date.now());

  $effect(() => {
    const timer = setInterval(() => (now = Date.now()), 1000);
    return () => clearInterval(timer);
  });

  const secondsLeft = $derived(Math.max(0, Math.round((endsAt - now) / 1000)));
  const text = $derived(`${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, "0")}`);
</script>

<!-- A timer isn't read aloud on every change. -->
<span role="timer">{text}</span>

<style>
  span {
    font-variant-numeric: tabular-nums;
  }
</style>
