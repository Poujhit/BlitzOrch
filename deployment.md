Ok so this is how I am thinking for deployemnt in future.
two modes, k8s and docker mode.
in docker mode, both the orchestrator and the pep will run a container in different ports (like how n8n is)
in k8s mode I can deploy the orchestrator seperately and pep seperately and scale both seperately based on usage using so.

in both mode, while creating the env, a super user is created. that user has to give the dependencies needed for their python ennvironment.

how it is given and handled in both modes you should tell.
