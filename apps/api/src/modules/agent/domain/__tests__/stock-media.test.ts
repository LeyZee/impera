import { describe, expect, it } from 'vitest';

import { checkStockMedia } from '../stock-media';

const codes = (bubbles: readonly string[]) => checkStockMedia(bubbles).map((v) => v.code);

describe('checkStockMedia (Charles 04/12): a media of her script is stock, never his', () => {
  it('reads her words that make the media his', () => {
    for (const text of [
      'je l’ai filmée rien que pour toi',
      'une vidéo faite exprès pour toi',
      'j’ai fait exactement ce que tu m’as dit',
      'regarde, c’est ce que tu m’as demandé',
      'comme tu voulais bébé',
      'tu vas m’entendre gémir ton prénom',
    ])
      expect(codes([text]), text).toEqual(['stock_media_made_his']);
  });

  it('lets her own words of the moment through', () => {
    for (const text of [
      'je pense à toi en la regardant',
      'tu vas adorer ce que je fais là-dessous',
      'je mouille rien qu’à imaginer ta tête',
      'ouvre, et dis-moi ce que tu ressens',
    ])
      expect(codes([text]), text).toEqual([]);
  });
});
