import {isLinkedSupplierImage} from './linked-supplier-images';
import {imageMatchesSlug} from './mp-id';
import {productGalleryImages} from './product-gallery';

export type PhotoRow={slug:string;primary_image:string;gallery_images?:unknown};
export function cataloguePhoto(row:PhotoRow){
  const safe=(u:string)=>/^\/(?![\/\\])/.test(u)||isLinkedSupplierImage(u);
  if(row.primary_image && safe(row.primary_image) && imageMatchesSlug(row.primary_image,row.slug))return row.primary_image;
  return productGalleryImages('',row.gallery_images,row.slug).find(safe)||'';
}
