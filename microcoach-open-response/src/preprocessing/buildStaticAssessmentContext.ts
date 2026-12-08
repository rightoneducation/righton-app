import type {
    OcrProvider
    , StaticAssessmentContext
    , StaticContextPdfs
} from '../types/buildStaticAssessmentContext.types';
import type { Mistral } from '@mistralai/mistralai';
import { extractWithMistralOcr } from './ocr-extractors';

export const buildStaticAssessmentContext = async ( {
    questionPDF
    , teacherAnswerKeyPDF
    , rubricPDF
    , pedagogicalInformationPDF
}: StaticContextPdfs, provider: OcrProvider, mistral?: Mistral ): Promise<StaticAssessmentContext> => {
    try {
        console.log( 'Selected OCR provider:', provider );

        switch ( provider ) {
            case 'mistral': {
                if ( !mistral ) {
                    throw new Error( 'A Mistral client is required for the mistral provider.' );
                }

                const [
                    questionText
                    , teacherAnswerKeyText
                    , rubricText
                    , pedagogicalInformationText
                ] = await Promise.all( [
                    extractWithMistralOcr( questionPDF, mistral, 'question' )
                    , extractWithMistralOcr( teacherAnswerKeyPDF, mistral, 'teacher answer key' )
                    , rubricPDF === undefined
                        ? Promise.resolve( undefined )
                        : extractWithMistralOcr( rubricPDF, mistral, 'rubric' )
                    , extractWithMistralOcr( pedagogicalInformationPDF, mistral, 'pedagogical information' )
                ] );

                return {
                    questionText
                    , teacherAnswerKeyText
                    , rubricText
                    , pedagogicalInformationText
                };
            }

            case 'mathpix':
                break;
            case 'open-source':
                break;
            default:
                throw new Error( `Unsupported OCR provider: ${ provider }` );
        }
    } catch ( err ) {
        console.error( err, 'Could not build static context' );
        throw err;
    }
};
