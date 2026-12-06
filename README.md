# Bhairavi Projects: 3D scroll landing page

Scroll-driven Three.js site: an ink floor plan on drafting paper becomes a white architectural model, then a finished, furnished, landscaped house at dusk.

## Run
    npm install      # first time only
    npm run dev      # http://localhost:5173
    npm run build    # production files in dist/

## Replace before going live
- Stats in the "numbers" section of index.html (120+, 15 yrs, ...) are PLACEHOLDERS.
- Email / phone in the contact section are placeholders.
- The "B" monogram is a stand-in; swap in the real logo (index.html header + loader).
- The enquiry form is front-end only; connect it to an email service or CRM.

## Quality modes
Quality is picked automatically per device (low / mid / high) and lowers its own
resolution if the frame rate drops. To test by hand, add ?quality=low or
?quality=high to the URL.

## Where things live
- src/main.js: scroll timeline (what builds when), camera path, UI, theme switching
- src/scene/house.js: walls, glazing, fins, furniture, faucet
- src/scene/landscape.js: deck, pool, trees
- src/scene/world.js: sky, paper/lawn ground, lighting, device tiers, adaptive resolution
- src/scene/materials.js: materials and the paper-model-to-real shader
