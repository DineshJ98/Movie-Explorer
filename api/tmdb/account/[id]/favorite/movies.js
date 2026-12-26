import { tmdbRoute } from '../../../../../server/tmdbProxy.js'

export default tmdbRoute({
  methods: ['GET'],
  resource: (req) => `account/${String(req.query?.id ?? '')}/favorite/movies`,
})
