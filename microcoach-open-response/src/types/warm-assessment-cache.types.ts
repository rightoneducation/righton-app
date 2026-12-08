import type { ResponseInput, ResponseUsage } from 'openai/resources/responses/responses';
import type { StaticAssessmentContext, StaticContextPdfs } from './buildStaticAssessmentContext.types';

export type AssessmentCacheInput = StaticContextPdfs & StaticAssessmentContext;

export interface SharedAssessmentRequest {
    model: string;
    input: ResponseInput;
    store: false;
    prompt_cache_options: {
        mode: 'explicit';
        ttl: '30m';
    };
}

export interface AssessmentCacheWarmResult {
    sharedRequest: SharedAssessmentRequest;
    responseId: string;
    acknowledgement: 'READY';
}
