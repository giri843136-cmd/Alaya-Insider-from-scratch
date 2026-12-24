import { mpIdFromUrl, mpIdFromSlug, imageMatchesSlug } from '../mp-id';

describe('mp-id', () => {
  it('extracts ids from URLs and slugs', () => {
    expect(mpIdFromUrl('https://rukimniproduct.images-amazon.com/images/I/MP000000030237652_437Wx649H_2.jpg')).toBe('000000030237652');
    expect(mpIdFromSlug('oh-rare-embroidered-dress-mp000000030237645')).toBe('000000030237645');
    expect(mpIdFromUrl('/api/uploads/x.jpg')).toBeNull();
    expect(mpIdFromSlug('plain-slug')).toBeNull();
  });
  it('accepts matching ids and unprovable pairs', () => {
    expect(imageMatchesSlug('https://x/MP000000030237645_1.jpg', 'dress-mp000000030237645')).toBe(true);
    expect(imageMatchesSlug('/api/uploads/x.jpg', 'dress-mp000000030237645')).toBe(true);
    expect(imageMatchesSlug('https://x/MP000000030237645_1.jpg', 'plain-slug')).toBe(true);
  });
  it('rejects neighbouring ids (the /looks photo/slug mismatch)', () => {
    expect(imageMatchesSlug('https://x/MP000000030237652_1.jpg', 'dress-mp000000030237645')).toBe(false);
    expect(imageMatchesSlug('https://x/MP000000020897364_1.jpg', 'shoes-mp000000020897396')).toBe(false);
    expect(imageMatchesSlug('https://x/MP000000025439870_1.jpg', 'earrings-mp000000025439876')).toBe(false);
  });
});
