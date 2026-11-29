import { google } from 'googleapis';
import { db } from '../db'; // Direct DB access
import { googleCalendarTokens } from '@shared/schema';
import { eq } from 'drizzle-orm';

const CLIENT_ID = process.env.GOOGLE_CLIENT_ID;
const CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET;
const REDIRECT_URI = process.env.GOOGLE_REDIRECT_URI || 'https://financeiro.ehspro.com.br/api/auth/google/callback';

// Cria uma instância isolada por operação para evitar vazamento de credenciais entre usuários concorrentes
function createOAuthClient(accessToken?: string, refreshToken?: string) {
    const client = new google.auth.OAuth2(CLIENT_ID, CLIENT_SECRET, REDIRECT_URI);
    if (accessToken || refreshToken) {
        client.setCredentials({
            ...(accessToken ? { access_token: accessToken } : {}),
            ...(refreshToken ? { refresh_token: refreshToken } : {}),
        });
    }
    return client;
}

export const googleCalendarService = {
    getAuthUrl: (state: string) => {
        const oauth2Client = createOAuthClient();
        const scopes = [
            'https://www.googleapis.com/auth/calendar',
            'https://www.googleapis.com/auth/userinfo.email'
        ];

        return oauth2Client.generateAuthUrl({
            access_type: 'offline', // Crucial for refresh token
            scope: scopes,
            prompt: 'consent', // Force consent to ensure refresh_token is returned
            state, // Proteção contra OAuth CSRF
        });
    },

    getTokens: async (code: string) => {
        const oauth2Client = createOAuthClient();
        const { tokens } = await oauth2Client.getToken(code);
        return tokens;
    },

    getUserEmail: async (accessToken: string) => {
        const oauth2Client = createOAuthClient(accessToken);
        const oauth2 = google.oauth2({ version: 'v2', auth: oauth2Client });
        const res = await oauth2.userinfo.get();
        return res.data.email;
    },

    listEvents: async (accessToken: string, refreshToken: string, timeMin?: Date, timeMax?: Date) => {
        const oauth2Client = createOAuthClient(accessToken, refreshToken);
        const calendar = google.calendar({ version: 'v3', auth: oauth2Client });

        try {
            const response = await calendar.events.list({
                calendarId: 'primary',
                timeMin: timeMin?.toISOString() || new Date().toISOString(),
                timeMax: timeMax?.toISOString(),
                maxResults: 2500,
                singleEvents: true,
                orderBy: 'startTime',
            });
            return response.data.items || [];
        } catch (error) {
            console.error('Error fetching calendar events:', error);
            throw error;
        }
    },

    updateEvent: async (accessToken: string, refreshToken: string, eventId: string, eventData: { summary?: string, description?: string, start?: Date, allDay?: boolean, recurrence?: string[], colorId?: string, reminders?: any, extendedProperties?: any }) => {
        const oauth2Client = createOAuthClient(accessToken, refreshToken);
        const calendar = google.calendar({ version: 'v3', auth: oauth2Client });

        const eventResource: any = {};
        if (eventData.summary) eventResource.summary = eventData.summary;
        if (eventData.description) eventResource.description = eventData.description;
        if (eventData.recurrence) eventResource.recurrence = eventData.recurrence;
        if (eventData.colorId) eventResource.colorId = eventData.colorId;
        if (eventData.reminders) eventResource.reminders = eventData.reminders;
        if (eventData.extendedProperties) eventResource.extendedProperties = eventData.extendedProperties;

        if (eventData.start) {
            if (eventData.allDay) {
                const dateStr = eventData.start.toISOString().split('T')[0];
                eventResource.start = { date: dateStr };
                const endDate = new Date(eventData.start);
                endDate.setDate(endDate.getDate() + 1);
                eventResource.end = { date: endDate.toISOString().split('T')[0] };
            } else {
                eventResource.start = { dateTime: eventData.start.toISOString() };
                const endDate = new Date(eventData.start.getTime() + 60 * 60 * 1000);
                eventResource.end = { dateTime: endDate.toISOString() };
            }
        }

        try {
            const response = await calendar.events.patch({
                calendarId: 'primary',
                eventId: eventId,
                requestBody: eventResource,
            });
            return response.data;
        } catch (error) {
            console.error('Error updating calendar event:', error);
            throw error;
        }
    },

    createEvent: async (accessToken: string, refreshToken: string, eventData: { summary: string, description?: string, start: Date, allDay?: boolean, recurrence?: string[], colorId?: string, reminders?: any, extendedProperties?: any }) => {
        const oauth2Client = createOAuthClient(accessToken, refreshToken);
        const calendar = google.calendar({ version: 'v3', auth: oauth2Client });

        const eventResource: any = {
            summary: eventData.summary,
            description: eventData.description,
            recurrence: eventData.recurrence,
            colorId: eventData.colorId,
            reminders: eventData.reminders,
            extendedProperties: eventData.extendedProperties
        };

        if (eventData.allDay) {
            const dateStr = eventData.start.toISOString().split('T')[0];
            eventResource.start = { date: dateStr };
            const endDate = new Date(eventData.start);
            endDate.setDate(endDate.getDate() + 1);
            eventResource.end = { date: endDate.toISOString().split('T')[0] };
        } else {
            eventResource.start = { dateTime: eventData.start.toISOString() };
            // Default 1 hour duration if not specified
            const endDate = new Date(eventData.start.getTime() + 60 * 60 * 1000);
            eventResource.end = { dateTime: endDate.toISOString() };
        }

        try {
            const response = await calendar.events.insert({
                calendarId: 'primary',
                requestBody: eventResource,
            });
            return response.data;
        } catch (error) {
            console.error('Error creating calendar event:', error);
            throw error;
        }
    },

    getCalendarClient: async (accessToken: string, refreshToken: string) => {
        const oauth2Client = createOAuthClient(accessToken, refreshToken);
        return google.calendar({ version: 'v3', auth: oauth2Client });
    }
};
