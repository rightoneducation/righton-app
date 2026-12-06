import type {
    OcrProvider
    , StaticAssessmentContext
    , StaticContextPdfs
} from './buildStaticAssessmentContext.types';
import { Mistral } from '@mistralai/mistralai';
import { extractWithMistralOcr } from './ocr-extractors';

export const buildStaticAssessmentContext = async ( {
    questionPDF
    , answerPDF
    , rubricPDF
    , pedagogicalInformationPDF
}: StaticContextPdfs, provider: OcrProvider ): Promise<StaticAssessmentContext> => {
    try {
        switch ( provider ) {
            case 'mistral': {
                const mistralApiKey = process.env.MISTRAL_API_KEY;

                if ( !mistralApiKey ) {
                    throw new Error( 'MISTRAL_API_KEY is required.' );
                }

                const mistral = new Mistral( { apiKey: mistralApiKey } );
                const [
                    question
                    , answerKey
                    , rubric
                    , pedagogicalInformation
                ] = await Promise.all( [
                    extractWithMistralOcr( questionPDF, mistral )
                    , extractWithMistralOcr( answerPDF, mistral )
                    , rubricPDF === undefined
                        ? Promise.resolve( undefined )
                        : extractWithMistralOcr( rubricPDF, mistral )
                    , extractWithMistralOcr( pedagogicalInformationPDF, mistral )
                ] );

                return {
                    question
                    , answerKey
                    , rubric
                    , pedagogicalInformation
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
