import 'dotenv/config';
import { getInputFiles } from './preprocessing/load-input-file';
import { buildStaticAssessmentContext } from './preprocessing/buildStaticAssessmentContext';


export const main = async (): Promise<void> => {
    const {
        questionPDF
        , answerPDF
        , studentResponsesPDF
        , rubricPDF
        , pedagogicalInformationPDF
    } = await getInputFiles();

    const staticContext = await buildStaticAssessmentContext( {
        questionPDF
        , answerPDF
        , rubricPDF
        , pedagogicalInformationPDF
    }, 'mistral' );

};


main().catch( ( error: unknown ) => {
    console.error( 'Open-response pipeline failed:', error );
    process.exitCode = 1;
} );
