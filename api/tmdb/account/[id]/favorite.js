import { tmdbRoute } from '../../../../server/tmdbProxy.js'

export default tmdbRoute({
  methods: ['POST'],
  resource: (req) => `account/${String(req.query?.id ?? '')}/favorite`,
})
