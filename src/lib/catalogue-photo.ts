import {isLinkedSupplierImage} from './linked-supplier-images';
import {imageMatchesSlug} from './mp-id';
import {productGalleryImages} from './product-gallery';

export type PhotoRow={slug:string;primary_image:string;gallery_images?:unknown};
// Only site assets or licensed supplier CDN images can be rendered. Next Image
// has no remotePatterns, so arbitrary legacy URLs can also crash a public card.
export function isCatalogueImage(u:unknown):u is string{
  return typeof u==='string' && ((/^\/(?![\/\\])/.test(u)&&!/[\\\s]/.test(u))||isLinkedSupplierImage(u));
}
export function cataloguePhoto(row:PhotoRow){
  if(isCatalogueImage(row.primary_image)&&imageMatchesSlug(row.primary_image,row.slug))return row.primary_image;
  return productGalleryImages('',row.gallery_images,row.slug,isCatalogueImage)[0]||'';
}
