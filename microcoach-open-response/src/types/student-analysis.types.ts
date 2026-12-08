import type { Response } from 'openai/resources/responses/responses';

export interface StudentAnalysisBatchResult {
    individualStudentAnalyses: {
        sourcePageNumber: number;
        response: Response;
    }[];
    failedPages: {
        sourcePageNumber: number;
        error: string;
    }[];
}
