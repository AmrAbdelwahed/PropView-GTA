# PropView GTA

Agents need to save a draft, know who can see it and open a tour during a showing. Buyers land on property media and can choose **View tower**. Keep the agent’s imagery in focus. Reserve sample photography for the demo and sign-in page.

## Architecture and colour

The reference for Absolute World is [Jonathan Leijonhufvud’s photography](https://jlap.com/en/projects/commissioned/absolute-towers/). Preserve the continuous light balcony edges, blue glazed recesses and two distinct silhouettes. Keep the opening camera clear of the navigation and credit line. Label simulations and illustrative details separately from captured views.

Use the semantic tokens in `src/style.css` for both the viewer and workspace. Follow the device colour scheme. In daylight use silver (#f5f8f8), graphite text (#152327) and a deep teal action (#155d56). In the dark use graphite (#12191c), silver text (#f3f7f7) and a sea glass action (#a2dbcf). Reserve accent colour for selections, links, focus and the primary action. Use near-opaque surfaces over changing imagery.

Use locally served Newsreader for editorial headings, Plus Jakarta Sans for interface text and JetBrains Mono for measurements and short labels. Separate listings with quiet rules. Use 6px corners for small controls, 10px for panels and 14px for larger surfaces.

## Layout and motion

Keep design variance at 5/10, motion at 4/10 and visual density at 4/10. Let the architecture carry the asymmetry. Group the camera presets in one reachable row, leaving the middle of the scene free. Use a short, interruptible orbit to preserve orientation between viewpoints. Stop rendering once the scene settles. Switch views immediately for reduced motion.

Use an 8px spacing rhythm with 16–24px between groups, a maximum content width of 1080px for the workspace and single-column forms on phones. Native dialogs, persistent labels, a visible focus ring, 44px action targets and polite status text support keyboard and touch interactions. Confirm publishing, unpublishing and irreversible removal.

## Residential listings

The import dialog follows the workspace editor. Use one keyboard-accessible drop area, a compact summary, and editable labels paired with uncropped thumbnails. Keep the review actions visible during long selections. On phones, align each thumbnail beside its label. Reserve the accent for actions and focus. Buyers start and pause the photo reel explicitly. Manual navigation stops playback.

For a showing, let buyers browse the agent's own photos and inspect a floor plan before requesting a visit. Use [The Modern House](https://themodernhouse.com/sales-list/the-beach) as a reference for the emphasis on photography, short facts and direct access to plans. Keep PropView's type, colours and controls. Lead with the first exterior image if supplied, keep the price near the address and use ruled sections for details. Never fill missing rooms with stock images. A tap opens the uncropped image. Keep the sun compass north-up with a gold marker and a text equivalent. Distinguish the directional estimate from measured shade.
