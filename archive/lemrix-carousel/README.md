# Lemrix carousel archive

Saved from production commit 4342b0fa402cbc7bab4b9468705561261ff200a0 before removing the showroom from the live shop. This folder is outside dist/ and not copied into the Vercel public output.

Open demo.html directly in a browser. It embeds the portable adaptation, original slide transforms, easing, proportional spacing, click, keyboard, swipe and trackpad navigation. It uses synthetic SVG artwork and system fonts, without shop backend or account dependencies.

For reuse, copy the showroom HTML from the demo, the CSS (scope to your component and remove unrelated legacy shop rules), showroom-layout.js and carousel.js. Load the layout script before carousel.js. Call mountLemrixCarousel(items, onActivate) with a nonempty array of objects with unique id, name, image URL and optional subtitle, price and href. One instance per page (fixed element IDs). Callback receives the chosen item. Replace the sample data and set your desired branding. The standalone demo is an adaptation, not the original entire shop.

original/ contains unchanged source snapshots with original relative paths; these retain original dependencies. Exact original tree: https://github.com/nijamii2027/Lemrix/tree/4342b0fa402cbc7bab4b9468705561261ff200a0. No product data, customer records, credentials or font files copied.
