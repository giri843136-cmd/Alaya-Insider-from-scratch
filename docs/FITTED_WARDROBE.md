# Catalogue fitting assets

The atelier reads published fashion rows and the active market from the existing database. Search by title or product slug to reach an eligible item outside the suggested set. A newly published row needs a recognized garment or accessory name, supported fashion category, valid retailer link, in-stock status and matching primary image. Refresh the page to see new suggestions after import. Search always reads current listings. The product inset is a reference, with no inferred fit or body measurements.

## Adding the model

Export a self-contained GLB in metres, Y up, facing +Z, with the origin at floor centre. Use a fixed pose and neutral fitted base clothing. Preserve PBR texture assignments, UVs, tangents, hair transparency and separate eyes. Use portable uncompressed glTF geometry and embedded PNG or JPEG textures. Validate the asset in a modern WebGL2 browser.

Install the model at `public/studio/fitting/women/body.glb` or `public/studio/fitting/men/body.glb`. Each selected item requires a separately fitted file under the same directory at `items/<product-slug>.glb`. Match the database slug exactly. Export only that piece in the same pose and global coordinates as the body, including both shoes for a pair. Never recenter a garment on export. Fit chains around the neckline, clear the skin and collar, and check both sides of bracelets, earring pairs and straps. Respect the merchant's reproduction rights. Publish only reviewed assets with the app. Replace the complete set together if the pose changes.

The server checks for the body and individual assets when the page opens. A complete selection activates the lazy Three.js viewer. A change rebuilds the preview from the selected slugs. A missing or failed asset leaves the photographs available. Ordinary supplier images alone do not supply garment geometry. The model and fitted garments require a visual review before enabling them. No sample replaces missing stock.
