import type { Mistral } from '@mistralai/mistralai';

export const extractWithMistralOcr = async (
    pdf: Buffer
    , mistral: Mistral
    , documentName = 'document'
): Promise<string> => {
    console.log( 'Starting OCR:', documentName );
    const result = await mistral.ocr.process( {
        model: 'mistral-ocr-2512'
        , document: {
            type: 'document_url'
            , documentUrl: `data:application/pdf;base64,${ pdf.toString( 'base64' ) }`
        }
    } );

    console.log( 'Finished OCR:', documentName, '- pages:', result.pages.length );

    return result.pages
        .map( ( page ) => page.markdown )
        .join( '\n\n---\n\n' );
};

export const extractWithMathPix = async ( pdf: Buffer ): Promise<Buffer> => {
    return pdf;
};

export const extractWithOpenSourceOcr = async ( pdf: Buffer ): Promise<Buffer> => {
    return pdf;
};
