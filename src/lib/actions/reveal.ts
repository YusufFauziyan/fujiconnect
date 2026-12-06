/** Adds `.is-visible` when the element scrolls into view (pairs with `[data-reveal]` CSS). */
export function reveal(node: HTMLElement, index = 0) {
	node.dataset.reveal = '';
	node.style.setProperty('--reveal-i', String(index));
	if (typeof IntersectionObserver === 'undefined') {
		node.classList.add('is-visible');
		return {};
	}
	const io = new IntersectionObserver(
		(entries) => {
			for (const e of entries) {
				if (e.isIntersecting) {
					node.classList.add('is-visible');
					io.disconnect();
				}
			}
		},
		{ rootMargin: '0px 0px -8% 0px', threshold: 0.12 }
	);
	io.observe(node);
	return { destroy: () => io.disconnect() };
}
