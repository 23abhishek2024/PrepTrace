import api from "../utils/axios"


export const startInterview = async (data) => {
    try {
        const response = await api.post("/api/interview/start" , data)
        return response.data
    } catch (error) {
        console.log(error)
        return null
    }
}

export const getInterview = async (id) => {
    try {
        const response = await api.get(`/api/interview/${id}`)
        console.log(response.data)
        return response.data
    } catch (error) {
        console.log(error)
        return null
    }
}


// On an error the server's message is returned (e.g. 409 "still being scored",
// 429 "too many requests"), so the page can show the real reason.
const errorResult = (error, fallback) => ({
    success: false,
    message: error.response?.data?.message || fallback,
})

export const submitAnswer = async (data) => {
     try {
        const response = await api.post(`/api/interview/answer` , data)
        return response.data
    } catch (error) {
        console.log(error)
        return errorResult(error, "Could not submit the answer. Check that the backend is running and try again.")
    }
}

// End the interview early; `answer` is the text currently in the answer box (may be empty)
export const endInterview = async (data) => {
    try {
        const response = await api.post(`/api/interview/end`, data)
        return response.data
    } catch (error) {
        console.log(error)
        return errorResult(error, "Could not end the interview. Check that the backend is running and try again.")
    }
}

export const getAllInterviews = async () => {
     try {
        const response = await api.get(`/api/interview/all`)
        console.log(response.data)
        return response.data
    } catch (error) {
        console.log(error)
        return null
    }
}
