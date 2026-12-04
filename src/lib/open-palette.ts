let controller: { openPalette: (triggerEl?: HTMLElement | null) => Promise<void> } | null = null;
let lastTrigger: HTMLElement | null = null;

export async function triggerCommandPalette(triggerEl?: HTMLElement | null): Promise<void> {
  lastTrigger = triggerEl ?? (document.activeElement as HTMLElement | null);

  if (!controller) {
    const [{ mount }, mod] = await Promise.all([
      import('svelte'),
      import('../components/CommandPalette.svelte'),
    ]);
    const container = document.createElement('div');
    document.body.appendChild(container);
    controller = mount(mod.default, {
      target: container,
      props: {
        initialOpen: true,
        onClose: () => {
          lastTrigger?.focus();
        },
      },
    }) as unknown as { openPalette: (triggerEl?: HTMLElement | null) => Promise<void> };
    return;
  }

  await controller.openPalette(lastTrigger);
}
