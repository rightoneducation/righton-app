/* eslint-disable @typescript-eslint/naming-convention */
import type { Mistral } from '@mistralai/mistralai';
import type { StudentAnalysisBatchResult } from '../types/student-analysis.types';
import { PDFDocument } from 'pdf-lib';
import { createAnalysisClient } from '../clients/openai-client';
import { extractWithMistralOcr } from '../preprocessing/ocr-extractors';
import type { SharedAssessmentRequest } from '../types/warm-assessment-cache.types';

export const analyzeStudentResponses = async (
    sharedRequest: SharedAssessmentRequest
    , studentResponsesPDF: Buffer
    , mistral: Mistral
): Promise<StudentAnalysisBatchResult> => {
    const individualStudentAnalyses: StudentAnalysisBatchResult['individualStudentAnalyses'] = [];

    const failedPages: StudentAnalysisBatchResult['failedPages'] = [];

    const { client } = createAnalysisClient();

    const sourcePDF = await PDFDocument.load( studentResponsesPDF );
    const pageCount = sourcePDF.getPageCount();

    for ( let pageIndex = 0; pageIndex < pageCount; pageIndex++ ) {
        try {
            const singlePagePDF = await PDFDocument.create();
            const [ page ] = await singlePagePDF.copyPages( sourcePDF, [ pageIndex ] );
            singlePagePDF.addPage( page );

            const studentResponsePDFBuffer = Buffer.from( await singlePagePDF.save() );
            console.log( 'Processing student response on page:', pageIndex + 1 );

            const studentResponseText = await extractWithMistralOcr(
                studentResponsePDFBuffer
                , mistral
                , `Student response — page ${ pageIndex + 1 }`
            );

            const response = await client.responses.create( {
                ...sharedRequest
                , input: [
                    ...sharedRequest.input
                    , {
                        role: 'user'
                        , content: [
                            {
                                type: 'input_text'
                                , text: `Mode: INDIVIDUAL_ANALYSIS. Source page: ${ pageIndex + 1 }.`
                            }
                            , {
                                type: 'input_file'
                                , filename: `student-response-page-${ pageIndex + 1 }.pdf`
                                , file_data: `data:application/pdf;base64,${ studentResponsePDFBuffer.toString( 'base64' ) }`
                            }
                            , {
                                type: 'input_text'
                                , text: `Student response — extracted Markdown:\n${ studentResponseText }`
                            }
                        ]
                    }
                ]
            } );

            if ( response.status !== 'completed' || response.output_text.trim().length === 0 ) {
                const error = `Analysis incomplete or empty [status: ${ response.status }].`;

                failedPages.push( { sourcePageNumber: pageIndex + 1, error } );

                console.error( 'skipping failed analysis for page:', pageIndex + 1, error );
                continue;
            }

            individualStudentAnalyses.push( { sourcePageNumber: pageIndex + 1, response } );

        } catch ( error ) {
            failedPages.push( { sourcePageNumber: pageIndex + 1, error: String( error ) } );
            console.error( 'Skipping failed page:', pageIndex + 1, String( error ) );
            continue;
        }
    }

    console.log( 'Student analysis batch complete:', individualStudentAnalyses.length, 'succeeded,', failedPages.length, 'failed' );
    return { individualStudentAnalyses, failedPages };
};
