import type {
    OcrProvider
    , StaticAssessmentContext
    , StaticContextPdfs
} from './buildStaticAssessmentContext.types';
import { Mistral } from '@mistralai/mistralai';
import { extractWithMistralOcr } from './ocr-extractors';

export const buildStaticAssessmentContext = async ( {
    questionPDF
    , teacherAnswerKeyPDF
    , rubricPDF
    , pedagogicalInformationPDF
}: StaticContextPdfs, provider: OcrProvider ): Promise<StaticAssessmentContext> => {
    try {
        console.log( 'Selected OCR provider:', provider );

        switch ( provider ) {
            case 'mistral': {
                const mistralApiKey = process.env.MISTRAL_API_KEY;

                if ( !mistralApiKey ) {
                    throw new Error( 'MISTRAL_API_KEY is required.' );
                }

                const mistral = new Mistral( { apiKey: mistralApiKey } );
                console.log( 'Mistral client ready' );

                if ( rubricPDF === undefined ) {
                    console.log( 'No rubric supplied; skipping rubric extraction' );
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
