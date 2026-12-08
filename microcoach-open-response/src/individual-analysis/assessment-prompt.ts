import type { AssessmentDocument } from '../types/assessment-prompt.types';
import type { ResponseInputContent } from 'openai/resources/responses/responses';
import type { AssessmentCacheInput, SharedAssessmentRequest } from '../types/warm-assessment-cache.types';
import { INDIVIDUAL_ANALYSIS_SYSTEM_INSTRUCTIONS } from './system-instructions';

/* eslint-disable @typescript-eslint/naming-convention  */


const buildDocumentContent = ( document: AssessmentDocument ): ResponseInputContent[] => {
    const content: ResponseInputContent[] = [];

    if ( document.pdf !== undefined ) {
        content.push(
            { type: 'input_text', text: `${ document.label } — original PDF` }
            , {
                type: 'input_file'
                , filename: document.filename
                , file_data: `data:application/pdf;base64,${ document.pdf.toString( 'base64' ) }`
            }
        );
    }

    if ( document.text !== undefined ) {
        content.push( {
            type: 'input_text'
            , text: `${ document.label } — extracted Markdown:\n${ document.text }`
        } );
    }

    return content;
};

export const buildSharedAssessmentRequest = (
    context: AssessmentCacheInput
    , model: string
): SharedAssessmentRequest => {
    const documents: AssessmentDocument[] = [
        {
            label: 'Assessment question'
            , filename: 'question.pdf'
            , pdf: context.questionPDF
            , text: context.questionText
        }
        , {
            label: 'Teacher answer key'
            , filename: 'teacher-answer-key.pdf'
            , pdf: context.teacherAnswerKeyPDF
            , text: context.teacherAnswerKeyText
        }
        , {
            label: 'Rubric'
            , filename: 'rubric.pdf'
            , pdf: context.rubricPDF
            , text: context.rubricText
        }
        , {
            label: 'Pedagogical information'
            , filename: 'pedagogical-information.pdf'
            , pdf: context.pedagogicalInformationPDF
            , text: context.pedagogicalInformationText
        }
    ];

    return {
        model

        /*
         * we can set "store" to true when
         * we want to get indiv responses later not as a collective
         */
        , store: false

        , prompt_cache_options: { mode: 'explicit', ttl: '30m' }
        , input: [
            { role: 'developer', content: INDIVIDUAL_ANALYSIS_SYSTEM_INSTRUCTIONS }
            , {
                role: 'user'
                , content: [
                    ...documents.flatMap( buildDocumentContent )
                    , {
                        type: 'input_text'
                        , text: 'End of shared assessment materials. Student work is supplied separately.'
                        , prompt_cache_breakpoint: { mode: 'explicit' }
                    }
                ]
            }
        ]
    };
};
