import { createAnalysisClient } from '../clients/openai-client';
import { buildSharedAssessmentRequest } from './assessment-prompt';
import type { AssessmentCacheInput, AssessmentCacheWarmResult } from '../types/warm-assessment-cache.types';

export const warmAssessmentCache = async ( assessmentContext: AssessmentCacheInput ):
    Promise<AssessmentCacheWarmResult> => {

    const { client, model } = createAnalysisClient();

    const sharedRequest = buildSharedAssessmentRequest( assessmentContext, model );

    console.log( 'Warming assessment cache with:', model );


    const started = Date.now();
    const response = await client.responses.create( {
        ...sharedRequest
        , input: [ ...sharedRequest.input, { role: 'user', content: 'Mode: CONTEXT_PREPARATION. Reply exactly READY.' } ]
    } );

    console.log( 'Token usage for warm-up:', response.usage );
    console.log( 'warm-up duration ms:', Date.now() - started );

    if ( response.status !== 'completed' || response.output_text.trim() !== 'READY' ) {
        throw new Error( `Assessment warm-up did not return READY (status: ${ response.status }).` );
    }


    return {
        sharedRequest
        , responseId: response.id
        , acknowledgement: 'READY'
    };
};
