import { Mistral } from '@mistralai/mistralai';

export const createMistralClient = (): Mistral => {
    const apiKey = process.env.MISTRAL_API_KEY;

    if ( !apiKey ) {
        throw new Error( 'MISTRAL_API_KEY is required.' );
    }

    return new Mistral( { apiKey } );
};
