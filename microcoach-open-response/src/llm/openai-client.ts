import OpenAI from 'openai';

export const createAnalysisClient = (): { client: OpenAI; model: string } => {
    const apiKey = process.env.OPENAI_API_KEY ?? process.env.OPEN_API_KEY;
    const model = process.env.OPENAI_ANALYSIS_MODEL;

    if ( !apiKey ) {
        throw new Error( 'OPENAI_API_KEY is required.' );
    }

    if ( !model ) {
        throw new Error( 'OPENAI_ANALYSIS_MODEL is required.' );
    }

    return {
        client: new OpenAI( { apiKey } )
        , model
    };
};
